// The two places the betting module draws on other screens, each guarded by the build-time switch so that with it off
// they render nothing and the module is not in the bundle. Pages render <AddToSlipSlot .../> beside a leg; the shell
// renders <BetShellPanel .../> once beside the page.
import type { PlayerLeg } from "./combo/types";
import { BETTING } from "./features";
import { BETTING_MODULE, type AddToSlipProps, type RungAsksProps, type ShellPanelProps } from "./betting";

export function AddToSlipSlot(props: AddToSlipProps) {
  if (!BETTING) return null;
  const Slot = BETTING_MODULE.AddToSlip;
  return <Slot {...props} />;
}

export function BetShellPanel(props: ShellPanelProps) {
  if (!BETTING) return null;
  const Panel = BETTING_MODULE.ShellPanel;
  return <Panel {...props} />;
}

/** Kalshi asks and an estimated combined price for a finder parlay: nothing at all with the switch off. */
export function FinderPricesSlot(props: { legs: readonly PlayerLeg[] }) {
  if (!BETTING) return null;
  const Slot = BETTING_MODULE.FinderPrices;
  return <Slot legs={props.legs} />;
}

/** The asks of an alt-line ladder, beside our checked chance where one exists: nothing at all with the switch off. */
export function RungAsksSlot(props: RungAsksProps) {
  if (!BETTING) return null;
  const Slot = BETTING_MODULE.RungAsks;
  return <Slot {...props} />;
}
