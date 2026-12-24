import React from "react";
import {
  PopoverInteractionKind, Position,
} from "@blueprintjs/core";
import { t } from "../i18next_wrapper";
import { Markdown } from "./markdown";
import { Popover } from "./popover";

export interface HelpProps {
  text: string;
  onHover?: boolean;
  position?: Position;
  customIcon?: string;
  customClass?: string;
  links?: React.ReactElement[];
  title?: string;
  ariaLabel?: string;
  enableMarkdown?: boolean;
  isOpen?: boolean;
  setOpen?(): void;
  iconButton?: boolean;
  usePortal?: boolean;
  focusable?: boolean;
}

const canDefer = (props: HelpProps) =>
  props.isOpen == undefined && !props.onHover && !props.focusable &&
  !props.setOpen && !props.customClass;

export function Help(props: HelpProps) {
  const ariaLabel = props.ariaLabel
    || props.title
    || (!props.enableMarkdown ? t(props.text) : t("Help"));
  const [activated, setActivated] = React.useState(false);
  const target = <i title={props.title}
    role={props.focusable ? "button" : "tooltip"}
    tabIndex={props.focusable ? 0 : undefined}
    aria-label={ariaLabel}
    aria-expanded={false}
    aria-haspopup="menu"
    className={[
      "fa",
      props.customIcon || "fa-question-circle",
      "help-icon",
      props.iconButton ? "fb-icon-button" : "",
    ].filter(c => c).join(" ")}
    onClick={props.setOpen}
    onKeyDown={event => {
      if (props.focusable
        && ["Enter", " "].includes(event.key)) {
        event.preventDefault();
        event.currentTarget.click();
      }
    }} />;
  // Click-only tips need a positioner and dismissal handlers from first use.
  if (!activated && canDefer(props)) {
    return <span className="bp6-popover-wrapper">
      <span className="bp6-popover-target" onClick={() => setActivated(true)}>
        {target}
      </span>
    </span>;
  }
  return <Popover
    position={props.position || Position.TOP_RIGHT}
    interactionKind={props.onHover
      ? PopoverInteractionKind.HOVER
      : PopoverInteractionKind.CLICK}
    className={props.customClass}
    isOpen={props.isOpen}
    usePortal={props.usePortal}
    popoverClassName={"help"}
    defaultIsOpen={activated}
    target={target}
    content={<div className={"help-text-content"}>
      {props.enableMarkdown
        ? <Markdown>{props.text}</Markdown>
        : t(props.text)}
      {props.links}
    </div>} />;
}
