import { NextRequest, NextResponse } from 'next/server';
import { AuthError, requireActor, assertSameOrigin, type Actor } from '@/lib/auth';
import {
  ErpError,
  archiveSpamWebsiteSubmissions,
  computeWebsiteSubmissionBrandCounts,
  computeWebsiteSubmissionCategoryCounts,
  getWebsiteSubmissionById,
  listWebsiteSubmissions,
  overrideWebsiteSubmissionCategory,
  recordWebsiteSubmissionReply,
  updateWebsiteSubmissionStatus,
} from '@/lib/erp';
import { isValidSubmissionCategory, type SubmissionCategory } from '@/lib/inbox-classifier';
import {
  getMailChannelById,
  getPublicMailChannels,
  isEmailAllowedForChannel,
  resolvePreferredReplyFromEmail,
} from '@/lib/mail-channels';
import { sendAdminSubmissionReply } from '@/lib/notifications';
import { readJson } from '../../submission';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const PRIVATE_NO_STORE = { 'Cache-Control': 'private, no-store' };
const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

function buildInboxMeta(
  allSubmissions: ReturnType<typeof listWebsiteSubmissions>,
  filteredSubmissions = allSubmissions,
) {
  const mailChannels = getPublicMailChannels();
  return {
    websiteSubmissions: filteredSubmissions,
    categoryCounts: computeWebsiteSubmissionCategoryCounts(filteredSubmissions),
    brandCounts: computeWebsiteSubmissionBrandCounts(allSubmissions, mailChannels),
    mailChannels,
  };
}

function failure(error: unknown) {
  if (error instanceof AuthError || error instanceof ErpError) {
    return NextResponse.json(
      { ok: false, success: false, error: error.message },
      { status: error.status, headers: { 'Cache-Control': 'no-store' } },
    );
  }
  console.error('TAYCO admin submissions operation failed', {
    type: error instanceof Error ? error.name : 'unknown',
  });
  return NextResponse.json(
    { ok: false, success: false, error: 'Unable to complete this request.' },
    { status: 503, headers: { 'Cache-Control': 'no-store' } },
  );
}

async function handleStatusOrClassificationMutation(actor: Actor, body: Record<string, unknown>) {
  const action = String(body.action || '');
  const brandId = typeof body.brandId === 'string' && body.brandId.trim() ? body.brandId.trim().toLowerCase() : undefined;

  if (['mark_read', 'mark_unread', 'archive', 'restore', 'mark_all_read'].includes(action)) {
    const submissions = updateWebsiteSubmissionStatus(actor, {
      action: action as 'mark_read' | 'mark_unread' | 'archive' | 'restore' | 'mark_all_read',
      id: typeof body.id === 'string' ? body.id : undefined,
      brandId,
    });
    return NextResponse.json(
      {
        ok: true,
        success: true,
        ...buildInboxMeta(submissions),
      },
      { headers: PRIVATE_NO_STORE },
    );
  }

  if (action === 'reclassify') {
    const id = typeof body.id === 'string' ? body.id.trim() : '';
    if (!id) throw new ErpError(422, 'Submission reference is required.');
    const rawCat = body.category;
    let category: SubmissionCategory | null = null;
    if (rawCat !== null && rawCat !== undefined && rawCat !== '' && rawCat !== 'auto') {
      if (!isValidSubmissionCategory(rawCat)) {
        throw new ErpError(422, 'Invalid submission category.');
      }
      category = rawCat;
    }
    const item = overrideWebsiteSubmissionCategory(actor, id, category);
    const submissions = listWebsiteSubmissions(actor);
    return NextResponse.json(
      {
        ok: true,
        success: true,
        item,
        ...buildInboxMeta(submissions),
      },
      { headers: PRIVATE_NO_STORE },
    );
  }

  if (action === 'archive_spam') {
    const result = archiveSpamWebsiteSubmissions(actor, { brandId });
    const submissions = listWebsiteSubmissions(actor);
    return NextResponse.json(
      {
        ok: true,
        success: true,
        archivedCount: result.archivedCount,
        archivedIds: result.archivedIds,
        ...buildInboxMeta(submissions),
      },
      { headers: PRIVATE_NO_STORE },
    );
  }

  throw new ErpError(422, 'Invalid submission action.');
}

export async function GET(request: NextRequest) {
  try {
    const actor = await requireActor(request);
    if (actor.role !== 'admin') {
      throw new ErpError(403, 'Only an administrator can view website form submissions.');
    }
    const submissions = listWebsiteSubmissions(actor);
    const brandParam = (request.nextUrl?.searchParams ?? new URL(request.url).searchParams).get('brand')?.trim().toLowerCase() || '';
    const filtered =
      brandParam && brandParam !== 'all'
        ? submissions.filter((item) => item.brandId === brandParam)
        : submissions;
    return NextResponse.json(
      {
        ok: true,
        success: true,
        ...buildInboxMeta(submissions, filtered),
      },
      { headers: PRIVATE_NO_STORE },
    );
  } catch (error) {
    return failure(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const actor = await requireActor(request);
    assertSameOrigin(request);
    if (actor.role !== 'admin') {
      throw new ErpError(403, 'Only an administrator can manage website form submissions.');
    }
    const body = await readJson(request);
    return await handleStatusOrClassificationMutation(actor, body);
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const actor = await requireActor(request);
    assertSameOrigin(request);
    if (actor.role !== 'admin') {
      throw new ErpError(403, 'Only an administrator can manage website form submissions.');
    }
    const body = await readJson(request);

    // Maintain backwards compatibility for legacy POST status mutations
    if (
      typeof body.action === 'string' &&
      ['mark_read', 'mark_unread', 'archive', 'restore', 'mark_all_read', 'reclassify', 'archive_spam'].includes(
        body.action,
      )
    ) {
      return await handleStatusOrClassificationMutation(actor, body);
    }

    // Direct email reply from portal with fail-closed brand identity lock
    const id = typeof body.id === 'string' ? body.id.trim() : '';
    const subject = typeof body.subject === 'string' ? body.subject.trim() : '';
    const replyBody = typeof body.body === 'string' ? body.body.trim() : '';
    const replyTo = typeof body.replyTo === 'string' && body.replyTo.trim() ? body.replyTo.trim().toLowerCase() : undefined;
    const requestedChannelId = (
      typeof body.fromChannelId === 'string'
        ? body.fromChannelId
        : typeof body.brandId === 'string'
          ? body.brandId
          : ''
    )
      .trim()
      .toLowerCase();
    const requestedFromEmail = typeof body.fromEmail === 'string' ? body.fromEmail.trim().toLowerCase() : '';
    const confirmCrossBrand = body.confirmCrossBrand === true;

    if (!id) throw new ErpError(422, 'Submission reference is required.');
    if (!subject || subject.length > 300) throw new ErpError(422, 'Reply subject must be between 1 and 300 characters.');
    if (!replyBody || replyBody.length > 15_000) {
      throw new ErpError(422, 'Reply body must be between 1 and 15,000 characters.');
    }
    if (replyTo && !EMAIL_RE.test(replyTo)) {
      throw new ErpError(422, 'Invalid Reply-To email address.');
    }

    const submission = getWebsiteSubmissionById(actor, id);
    if (!submission) {
      throw new ErpError(404, 'Submission not found.');
    }
    if (!submission.senderEmail || !EMAIL_RE.test(submission.senderEmail.trim())) {
      throw new ErpError(422, 'This submission does not have a valid recipient email address.');
    }

    const targetChannelId = requestedChannelId || submission.brandId || 'tayco';
    const channel = getMailChannelById(targetChannelId);
    if (!channel) {
      throw new ErpError(422, `Unknown mail channel "${targetChannelId}".`);
    }

    if (channel.id !== submission.brandId && !confirmCrossBrand) {
      throw new ErpError(
        409,
        `Identity lock: this message arrived via ${submission.brandId.toUpperCase()} (${submission.recipientMailbox || submission.brandId}), not ${channel.displayName}. Explicitly confirm cross-brand override before sending from another domain.`,
      );
    }

    const resolvedFromEmail =
      requestedFromEmail ||
      resolvePreferredReplyFromEmail(
        channel,
        channel.id === submission.brandId ? submission.recipientMailbox : undefined,
      );

    if (!EMAIL_RE.test(resolvedFromEmail) || !isEmailAllowedForChannel(channel, resolvedFromEmail)) {
      throw new ErpError(
        422,
        `Sender address "${resolvedFromEmail}" is not allowed for ${channel.displayName} (${channel.allowedDomains.join(', ')}).`,
      );
    }

    const resolvedReplyTo = replyTo || resolvedFromEmail;
    if (!isEmailAllowedForChannel(channel, resolvedReplyTo)) {
      throw new ErpError(
        422,
        `Reply-To address "${resolvedReplyTo}" is not allowed for ${channel.displayName}.`,
      );
    }

    const sendRes = await sendAdminSubmissionReply({
      submissionId: submission.id,
      toEmail: submission.senderEmail,
      toName: submission.senderName,
      subject,
      bodyText: replyBody,
      brandId: channel.id,
      fromEmail: resolvedFromEmail,
      replyTo: resolvedReplyTo,
      inReplyTo: submission.messageId,
      references: typeof submission.payload?.references === 'string' ? submission.payload.references : null,
    });

    if (!sendRes.ok) {
      return NextResponse.json(
        {
          ok: false,
          success: false,
          error: sendRes.error || `Unable to send reply email via ${channel.displayName} Mail.`,
        },
        { status: 502, headers: PRIVATE_NO_STORE },
      );
    }

    const reply = recordWebsiteSubmissionReply(actor, {
      submissionId: submission.id,
      fromEmail: sendRes.fromEmail,
      toEmail: submission.senderEmail,
      replyTo: sendRes.replyTo,
      subject,
      bodyText: replyBody,
      providerId: sendRes.providerId ?? null,
      brandId: channel.id,
    });

    const item = getWebsiteSubmissionById(actor, submission.id);
    const submissions = listWebsiteSubmissions(actor);

    return NextResponse.json(
      {
        ok: true,
        success: true,
        reply,
        item,
        ...buildInboxMeta(submissions),
      },
      { status: 200, headers: PRIVATE_NO_STORE },
    );
  } catch (error) {
    return failure(error);
  }
}
