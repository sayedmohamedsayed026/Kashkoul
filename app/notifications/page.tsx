import type { Metadata } from "next";

import { PushSettings } from "@/components/PushSettings";

export const metadata: Metadata = {
  title: "الإشعارات",
  // Private, like the tracker: it shows a device list and an inbox connection.
  robots: { index: false, follow: false, nocache: true },
};

export default function NotificationsPage() {
  return (
    <section className="page tracker-page">
      <div className="section-head">
        <h2>الإشعارات</h2>
      </div>
      <p className="tracker__intro">
        إشعار على الموبايل كل ما تنزل حاجة جديدة في كشكول، ورسالة كل صباح بمتابعة التقديمات: مين ردّ،
        ومين لسه مستني، وقد إيه. الصفحة دي خاصة، وبتفتح بنفس حساب صفحة متابعة التقديمات.
      </p>
      <PushSettings />
    </section>
  );
}
