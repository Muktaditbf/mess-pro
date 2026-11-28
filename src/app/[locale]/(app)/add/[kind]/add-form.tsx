"use client";

import {
  BazarForm,
  BillForm,
  DepositForm,
  GuestForm,
  type Person,
} from "@/components/entry-forms";
import { useRouter } from "@/i18n/navigation";
import type { Cutoffs } from "@/lib/meals/cutoff";

export function AddForm({
  kind,
  people,
  categories,
  myMemberId,
  isManager,
  today,
  monthId,
  cutoffs,
  billsMode,
}: {
  kind: "bazar" | "deposit" | "bill" | "guest";
  people: Person[];
  categories: { id: string; label: string }[];
  myMemberId: string;
  isManager: boolean;
  today: string;
  monthId: string;
  cutoffs: Cutoffs;
  billsMode: "pool" | "separate";
}) {
  const router = useRouter();
  // Land where the new entry shows up.
  const done = () =>
    router.push(
      {
        guest: "/today",
        bazar: "/money/costs",
        deposit: "/money/deposits",
        bill: "/money/bills",
      }[kind],
    );
  const common = { people, myMemberId, isManager, today, onDone: done };

  switch (kind) {
    case "bazar":
      return <BazarForm {...common} />;
    case "deposit":
      return <DepositForm {...common} />;
    case "bill":
      return (
        <BillForm
          people={people}
          categories={categories}
          monthId={monthId}
          billsMode={billsMode}
          onDone={done}
        />
      );
    case "guest":
      return (
        <GuestForm
          people={people}
          myMemberId={myMemberId}
          isManager={isManager}
          cutoffs={cutoffs}
          onDone={done}
        />
      );
  }
}
