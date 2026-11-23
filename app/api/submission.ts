import { resolveReferenceImages } from '@/lib/reference-images';
import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { ErpError, submitWebsite } from '@/lib/erp';
import { dispatchPendingNotificationsInline, sendSubmissionAutoAck } from '@/lib/notifications';
import { notifyTayConnectLead } from '@/lib/connect-bridge';
export async function readJson(request:Request):Promise<Record<string,unknown>> {
 if(!request.headers.get('content-type')?.startsWith('application/json'))throw new ErpError(415,'Send this request as JSON.');
 if(Number(request.headers.get('content-length')||0)>20_000)throw new ErpError(413,'Request is too large.');
 const reader=request.body?.getReader();let length=0;const chunks:Uint8Array[]=[];
 if(!reader)throw new ErpError(400,'Request body is required.');
 while(true){const {done,value}=await reader.read();if(done)break;length+=value.byteLength;if(length>20_000){await reader.cancel();throw new ErpError(413,'Request is too large.');}chunks.push(value);}
 let value:unknown;try{value=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw new ErpError(400,'Check the request format.');}
 if(!value||Array.isArray(value)||typeof value!=='object')throw new ErpError(400,'Check the request format.');
 return value as Record<string,unknown>;
}
function originAllowed(request:Request) {
 const origin=request.headers.get('origin');if(!origin)return false;
 const allowed=[process.env.TAYCO_APP_URL,'https://tayco.llc','https://www.tayco.llc','https://tayroofing.org','https://www.tayroofing.org','https://taycoturnkey.com','https://www.taycoturnkey.com',...(process.env.TAYCO_EXTRA_ORIGINS||'').split(','),...(process.env.ALLOWED_ORIGINS||'').split(',')].map(s=>s?.trim()).filter(Boolean);
 if(allowed.includes(origin))return true;
 if(process.env.NODE_ENV!=='production'){try{const url=new URL(origin);return ['localhost','127.0.0.1'].includes(url.hostname)&&url.origin===new URL(request.url).origin;}catch{return false;}}
 return false;
}
function validate(input:Record<string,unknown>,kind:string) {
 if(input.website)throw new ErpError(422,'Unable to submit this request. Please contact TAYCO directly.');
 if(input.w9Path||input.insurancePath)throw new ErpError(422,'Please submit without attachments. Documents can be uploaded securely after account access is provided.');
 const out:Record<string,unknown>={};
  const common=['fullName','phone','email','company','notes'];
  const fields=kind==='vendor'?['businessName','contactName','phone','email','stateServed','citiesServed','trades','crewSize','yearsInBusiness','insured','notes','docsPending','licenseNumber']:kind==='estimate'?[...common,'projectType','projectLocation','projectDetails','sqft','budgetIllustrationUsd','referenceImageIds']:[...common,'states','portfolioSize','propertyType','workNeeded','timeline','budget','investmentRange','preferredContact','properties','activeProjects'];
 for(const [key,value] of Object.entries(input)){
  if(key.startsWith('_')||key==='website')continue;
    if(!fields.includes(key))throw new ErpError(422,'This form changed. Please reload and review the fields.');
  if(typeof value==='string')out[key]=value.trim().slice(0,5000);
  else if(typeof value==='number'&&Number.isFinite(value))out[key]=value;
  else if(typeof value==='boolean')out[key]=value;
  else if(Array.isArray(value)&&value.length<=50&&value.every(v=>typeof v==='string'))out[key]=value.map(v=>v.trim().slice(0,200));
  else throw new ErpError(422,'Check the submitted fields.');
 }
 if (kind === 'estimate') {
    try {
      const references = resolveReferenceImages(out.referenceImageIds);
      out.referenceImageIds = references.map(image => image.id);
      out.referenceImages = references;
    } catch (error) { throw new ErpError(422, error instanceof Error ? error.message : 'Review your reference images.'); }
  }
  for(const key of (kind==='vendor'?['businessName','contactName','phone','email']:['fullName','phone','email']))if(typeof out[key]!=='string'||!(out[key] as string).trim())throw new ErpError(422,'Please complete '+key.replace(/([A-Z])/g,' $1').toLowerCase()+'.');
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(out.email))||String(out.email).length>254)throw new ErpError(422,'Check your email address.');
 return out;
}
const IP_WINDOW_MS = 15 * 60_000;
const GLOBAL_WINDOW_MS = 60 * 60_000;
const MAX_TRACKED_IPS = 5_000;
const ipHits = new Map<string, number[]>();
let globalHits: number[] = [];

export function resetSubmissionRateLimitsForTests() {
  ipHits.clear();
  globalHits = [];
}

function clientIp(request: Request): string {
  const xff = request.headers.get('x-forwarded-for');
  if (xff) {
    const first = xff.split(',')[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp.slice(0, 64);
  return 'unknown';
}

function enforceSubmissionRateLimit(request: Request, now = Date.now()): number | null {
  const ipLimit = Math.max(1, Number(process.env.TAYCO_SUBMISSION_RATE_LIMIT_IP || 5));
  const globalLimit = Math.max(5, Number(process.env.TAYCO_SUBMISSION_RATE_LIMIT_GLOBAL || 60));

  globalHits = globalHits.filter((ts) => now - ts < GLOBAL_WINDOW_MS);
  if (globalHits.length >= globalLimit) {
    return Math.max(60, Math.ceil((GLOBAL_WINDOW_MS - (now - globalHits[0])) / 1000));
  }

  const ip = clientIp(request);
  if (ipHits.size >= MAX_TRACKED_IPS && !ipHits.has(ip)) {
    for (const [k, list] of ipHits) {
      const fresh = list.filter((ts) => now - ts < IP_WINDOW_MS);
      if (fresh.length === 0) ipHits.delete(k);
      else ipHits.set(k, fresh);
    }
  }
  const recent = (ipHits.get(ip) || []).filter((ts) => now - ts < IP_WINDOW_MS);
  if (recent.length >= ipLimit) {
    ipHits.set(ip, recent);
    return Math.max(30, Math.ceil((IP_WINDOW_MS - (now - recent[0])) / 1000));
  }
  recent.push(now);
  ipHits.set(ip, recent);
  globalHits.push(now);
  return null;
}

export async function receive(request:NextRequest,kind:'estimate'|'investor'|'vendor') {
 try {
  if(!originAllowed(request))throw new ErpError(403,'This request must be sent from the TAYCO website.');
  const retryAfterSec = enforceSubmissionRateLimit(request);
  if (retryAfterSec !== null) {
    return NextResponse.json(
      { success: false, error: 'Too many requests. Please wait a few minutes and try again.' },
      { status: 429, headers: { 'Cache-Control': 'no-store', 'Retry-After': String(retryAfterSec) } },
    );
  }
  const payload=validate(await readJson(request),kind);
  const entry=submitWebsite(kind,payload,request.headers.get('Idempotency-Key')||randomUUID(),Date.now());
  const leadName = kind === 'vendor'
    ? (typeof payload.contactName === 'string' && payload.contactName ? payload.contactName : typeof payload.businessName === 'string' ? payload.businessName : undefined)
    : (typeof payload.fullName === 'string' ? payload.fullName : undefined);
  void notifyTayConnectLead({
    referenceId: entry.id,
    kind,
    fullName: leadName,
    businessName: typeof payload.businessName === 'string' ? payload.businessName : (typeof payload.company === 'string' ? payload.company : undefined),
    email: typeof payload.email === 'string' ? payload.email : undefined,
    phone: typeof payload.phone === 'string' ? payload.phone : undefined,
    projectType: typeof payload.projectType === 'string' ? payload.projectType : (typeof payload.propertyType === 'string' ? payload.propertyType : undefined),
    projectLocation: typeof payload.projectLocation === 'string' ? payload.projectLocation : (typeof payload.stateServed === 'string' ? payload.stateServed : undefined),
    projectDetails: typeof payload.projectDetails === 'string' ? payload.projectDetails : (typeof payload.notes === 'string' ? payload.notes : (typeof payload.workNeeded === 'string' ? payload.workNeeded : undefined)),
  });
  const [notifyOutcome] = await Promise.allSettled([
    dispatchPendingNotificationsInline(),
    typeof payload.email === 'string' && payload.email
      ? sendSubmissionAutoAck({
          id: entry.id,
          formKind: kind,
          senderName: leadName,
          senderEmail: payload.email,
          senderPhone: typeof payload.phone === 'string' ? payload.phone : undefined,
          companyOrType:
            typeof payload.businessName === 'string'
              ? payload.businessName
              : typeof payload.company === 'string'
                ? payload.company
                : typeof payload.projectType === 'string'
                  ? payload.projectType
                  : typeof payload.propertyType === 'string'
                    ? payload.propertyType
                    : undefined,
          location:
            typeof payload.projectLocation === 'string'
              ? payload.projectLocation
              : typeof payload.citiesServed === 'string'
                ? payload.citiesServed
                : typeof payload.stateServed === 'string'
                  ? payload.stateServed
                  : typeof payload.states === 'string'
                    ? payload.states
                    : undefined,
          summary:
            typeof payload.projectDetails === 'string'
              ? payload.projectDetails
              : typeof payload.notes === 'string'
                ? payload.notes
                : typeof payload.workNeeded === 'string'
                  ? payload.workNeeded
                  : typeof payload.trades === 'string'
                    ? payload.trades
                    : undefined,
          payload,
        }).catch((err) => {
          console.error('TAYCO auto-ack unexpected error', {
            referenceId: entry.id,
            error: err instanceof Error ? err.message : 'unknown',
          });
        })
      : Promise.resolve(),
  ]);
  const notificationStatus = notifyOutcome.status === 'fulfilled' ? notifyOutcome.value : 'pending';
  return NextResponse.json({success:true,referenceId:entry.id,notificationStatus},{status:201,headers:{'Cache-Control':'no-store'}});
 }catch(error){if(error instanceof ErpError)return NextResponse.json({success:false,error:error.message},{status:error.status});console.error('TAYCO submission failed',{type:error instanceof Error?error.name:'unknown'});return NextResponse.json({success:false,error:'Your request could not be saved. Please retry or contact TAYCO directly.'},{status:503});}
}
