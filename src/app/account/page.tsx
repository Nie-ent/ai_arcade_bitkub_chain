import type { Metadata } from "next";
import AccountLink from "@/components/AccountLink";

export const metadata: Metadata = { title: "Account · Word Chain Arena" };

export default function AccountPage() {
  return (
    <main className="flex flex-1 flex-col items-center px-4 py-10 text-white">
      <AccountLink />
    </main>
  );
}
