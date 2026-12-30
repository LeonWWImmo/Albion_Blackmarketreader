// The Blackmarket Flipper's other looks: the same deals, filters and order as the six cities of CityBoard,
// drawn as a wall of rankings, a landscape over the list, or the list beside a poster. A deal opens on the scales in every one of them.
import { useMemo } from "react";
import { useBought } from "@shared/looks/kit";
import type { Look } from "@shared/looks/looks";
import "@shared/looks/fonts.css";
import "@shared/looks/frame.css";
import type { BoardProps } from "../CityBoard";
import type { Deal, Sort } from "../deals";
import { DealStage } from "./DealStage";
import { LandBoard } from "./LandBoard";
import { PosterBoard } from "./PosterBoard";
import { WallBoard } from "./WallBoard";
import "./looks.css";

export type LookProps = BoardProps & {
  /** every deal of the server, also what the filters hide: other cities' prices of the same item */
  every: Deal[];
  onView: (byCity: boolean) => void;
  onSort: (sort: Sort) => void;
};
export type ViewProps = LookProps & ReturnType<typeof useBought> & {
  /** a city, or null for all of them, whatever the view was before */
  goTo: (city: Deal["city"] | null) => void;
};

export default function LookBoard({ look, ...props }: LookProps & { look: Look }) {
  const { region, openKey, onOpen, deals, every, onCity, onView } = props;
  const marks = useBought(region);
  const goTo: ViewProps["goTo"] = (city) => {
    onView(city !== null);
    onCity(city);
  };
  const opened = useMemo(() => (openKey ? (deals.find((deal) => deal.key === openKey) ?? every.find((deal) => deal.key === openKey) ?? null) : null), [openKey, deals, every]);
  const View = look === "wall" ? WallBoard : look === "land" ? LandBoard : PosterBoard;
  return (
    <>
      <View {...props} {...marks} goTo={goTo} />
      {opened ? <DealStage deal={opened} deals={deals} every={every} region={region} span={props.span} onOpen={onOpen} onToast={props.onToast} {...marks} /> : null}
    </>
  );
}
