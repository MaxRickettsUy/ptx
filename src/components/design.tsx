"use client";

import { Menu } from "@base-ui/react/menu";
import { Check, ChevronDown, Palette } from "lucide-react";
import { createContext, useContext, useLayoutEffect, type ReactNode } from "react";
import { useStoredValue } from "@/hooks/use-stored-flag";

const designs = {
  volt: { name: "Volt", description: "Stadium lights", colors: ["#c2fc36", "#161a1f"] },
  press: { name: "Press", description: "Sports pages", colors: ["#1742cb", "#fff8e7"] },
  orbit: { name: "Orbit", description: "Midnight glass", colors: ["#c69dff", "#39265f"] },
  classic: { name: "Classic", description: "Original layout", colors: ["#2997ff", "#383838"] },
};

type Design = keyof typeof designs;
const isDesign = (value: string): value is Design => Object.hasOwn(designs, value);
const DesignContext = createContext<[Design, (design: Design) => void]>(["volt", () => {}]);

export function DesignProvider({ children }: { children: ReactNode }) {
  const setting = useStoredValue<Design>("ptx:design", "volt", isDesign);
  const [design] = setting;
  // Set tokens on the root so menus, sheets and dialogs rendered in portals match.
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.design = design;
    root.classList.toggle("dark", design !== "press");
  }, [design]);

  return <DesignContext value={setting}>{children}</DesignContext>;
}

export function useDesign() {
  return useContext(DesignContext)[0];
}

export function DesignSwitcher() {
  const [design, choose] = useContext(DesignContext);
  return (
    <Menu.Root>
      <Menu.Trigger title="Switch design" className="design-switch" aria-label={`Switch design, current design ${designs[design].name}`}>
        <Palette size={16} />
        {designs[design].name}
        <ChevronDown size={14} />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner sideOffset={6} align="start" className="z-100">
          <Menu.Popup className="w-56 rounded-xl border bg-popover p-1.5 text-popover-foreground shadow-xl">
            <p className="px-3 py-2 text-xs font-semibold text-muted-foreground">Board design</p>
            <Menu.RadioGroup value={design} onValueChange={choose}>
              {Object.entries(designs).map(([id, { name, description, colors }]) => (
                <Menu.RadioItem key={id} value={id} closeOnClick title={`Use the ${name} design`}
                  className="flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 outline-none data-highlighted:bg-accent">
                  <span className="size-8 rounded-full border" style={{ background: `linear-gradient(120deg, ${colors[0]} 50%, ${colors[1]} 50%)` }} />
                  <span className="flex-1 text-sm font-bold">
                    {name}
                    <span className="block text-xs font-normal text-muted-foreground">{description}</span>
                  </span>
                  <Menu.RadioItemIndicator><Check size={16} className="text-primary" /></Menu.RadioItemIndicator>
                </Menu.RadioItem>
              ))}
            </Menu.RadioGroup>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
