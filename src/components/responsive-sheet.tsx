"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";

const QUERY = "(min-width: 1024px)";
const subscribe = (onChange: () => void) => {
  const media = window.matchMedia(QUERY);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
};

/** Bottom sheet on phones, centered dialog on laptops (design system: forms). */
export function ResponsiveSheet({
  open,
  onOpenChange,
  title,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  children: ReactNode;
}) {
  const desktop = useSyncExternalStore(
    subscribe,
    () => window.matchMedia(QUERY).matches,
    () => false,
  );

  if (desktop) {
    return (
      <Dialog open={open} onOpenChange={(next) => onOpenChange(next)}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto rounded-sheet p-6 sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-heading text-[20px] font-semibold">
              {title}
            </DialogTitle>
          </DialogHeader>
          {children}
        </DialogContent>
      </Dialog>
    );
  }
  return (
    <Drawer open={open} onOpenChange={(next) => onOpenChange(next)}>
      <DrawerContent className="mx-auto w-full max-w-lg data-[swipe-direction=down]:rounded-t-sheet">
        <DrawerHeader className="px-5 pt-5">
          <DrawerTitle className="font-heading text-[20px] font-semibold">
            {title}
          </DrawerTitle>
        </DrawerHeader>
        <div className="overflow-y-auto px-5 pt-4 pb-[calc(24px+env(safe-area-inset-bottom))]">
          {children}
        </div>
      </DrawerContent>
    </Drawer>
  );
}
