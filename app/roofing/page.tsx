import Link from "next/link";
import RoofingGallery from "./RoofingGallery";
import styles from "./gallery.module.css";

export const metadata = {
  title: "Roofing Gallery | TAYCO LLC",
  description: "Explore 14 roofing systems, from asphalt shingles to low-slope membranes. See each roof through three stages in daylight and at night.",
};

export default function RoofingPage() {
  return (
    <main className={styles.page}>
      <div className={styles.wrap}>
        <div className={styles.intro}>
          <div>
            <Link href="/#types-of-work" className={styles.back}>← Trade Gallery</Link>
            <h1>Roofing <em>gallery</em></h1>
          </div>
          <p>Choose a roof, then compare the same view from preparation to finish, by day or by night.</p>
        </div>
        <RoofingGallery />
      </div>
    </main>
  );
}
