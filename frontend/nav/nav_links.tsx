import React from "react";
import { NavLinksProps } from "./interfaces";
import { Link } from "../link";
import {
  Panel, showSensors, showFarmware, PANEL_SLUG, TAB_ICON, PANEL_TITLE,
  clearGridPlanting, getPanelPath, getCurrentPanel,
  setPanelOpen,
} from "../farm_designer/panel_header";
import { ExternalUrl } from "../external_urls";
import { maybeBeacon } from "../help/tours";
import { Path } from "../internal_urls";
import { preloadPanel } from "../panel_loaders";

export const getLinks = (): Panel[] => [
  Panel.Plants,
  Panel.Weeds,
  Panel.Points,
  Panel.Curves,
  Panel.Sequences,
  Panel.SceneObjects,
  Panel.Regimens,
  Panel.FarmEvents,
  ...(showSensors() ? [Panel.Sensors] : []),
  Panel.Photos,
  ...(showFarmware() ? [Panel.Farmware] : []),
  Panel.Tools,
  Panel.Messages,
  Panel.Help,
  Panel.Settings,
];

export const NavLinks = (props: NavLinksProps) => {
  const active = getCurrentPanel(props.designer);
  const [, refresh] = React.useReducer(n => n + 1, 0);
  const titles = PANEL_TITLE();
  // Ignore the other links the pointer crosses on the way to its target.
  const timer = React.useRef<number | undefined>(undefined);
  const cancelHover = React.useCallback(() => clearTimeout(timer.current), []);
  React.useEffect(() => cancelHover, [cancelHover]);
  return <div className={"links"}>
    <div className={"nav-links"}>
      <Link id={"map"}
        to={Path.designer()}
        draggable={false}
        className={active === Panel.Map
          ? "active"
          : ""}
        onClick={() => {
          clearGridPlanting(props.dispatch, props.designer);
          props.close();
          props.dispatch(setPanelOpen(false));
        }}>
        <NavIconAndText panel={Panel.Map} title={titles[Panel.Map]}
          alertCount={props.alertCount} />
      </Link>
      {getLinks().map(panel => {
        const isActive = active === panel;
        const to = isActive ? Path.designer() : getPanelPath(panel);
        const preload = () => {
          cancelHover();
          void preloadPanel(panel, to);
        };
        const hover = () => {
          cancelHover();
          timer.current = window.setTimeout(preload, 60);
        };
        return <Link
          to={to}
          onPointerEnter={isActive ? undefined : hover}
          onPointerLeave={cancelHover}
          onFocus={isActive ? undefined : preload}
          className={[
            isActive ? "active" : "",
            maybeBeacon(PANEL_SLUG[panel], "soft", props.helpState),
          ].join(" ")}
          key={PANEL_SLUG[panel]}
          draggable={false}
          onClick={() => {
            clearGridPlanting(props.dispatch, props.designer);
            if (isActive || !props.designer.panelOpen) {
              props.dispatch(setPanelOpen(!isActive));
            } else {
              // Link updates the URL before the new panel finishes loading.
              refresh();
            }
            props.close();
          }}>
          <NavIconAndText panel={panel} title={titles[panel]}
            alertCount={props.alertCount} />
        </Link>;
      })}
      <a className={"shop-link"} key={"shop"}
        draggable={false} onClick={props.close}
        href={ExternalUrl.Store.home} target={"_blank"} rel={"noreferrer"}>
        <NavIconAndText panel={Panel.Shop} title={titles[Panel.Shop]}
          customMiniIcon={
            <div className={"external-icon"}>
              <i className="fa fa-external-link-square" />
            </div>} />
      </a>
    </div>
  </div>;
};

interface NavItemProps {
  panel: Panel;
  title: string;
  alertCount?: number;
  customMiniIcon?: React.ReactElement;
}

const NotificationCircle = (props: NavItemProps): React.ReactElement => {
  if (PANEL_SLUG[props.panel] === "messages"
    && props.alertCount && props.alertCount > 0) {
    return <div className={"saucer fun"}><p>{props.alertCount}</p></div>;
  }
  if (props.customMiniIcon) { return props.customMiniIcon; }
  return <div className={"no-notifications"} />;
};

const NavIcon = (props: NavItemProps) =>
  <div className={"link-icon"}>
    <img width={25} height={25}
      src={TAB_ICON[props.panel]}
      title={props.title} />
    <NotificationCircle {...props} />
  </div>;

const NavText = (props: NavItemProps) =>
  <div className={"nav-link-text"}
    data-title={props.title}>
    {props.title}
    <NotificationCircle {...props} />
  </div>;

const NavIconAndText = (props: NavItemProps) =>
  <div className={"link-icon-and-text"}>
    <NavIcon {...props} />
    <NavText {...props} />
  </div>;
