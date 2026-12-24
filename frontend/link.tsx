import React from "react";
import { navigateToMap } from "./farm_designer/panel_navigation";
import { Path } from "./internal_urls";
import { useNavigate } from "react-router";

interface LinkProps extends React.AnchorHTMLAttributes<HTMLAnchorElement> {
  to: string;
  children?: React.ReactNode | React.ReactNode[];
  style?: React.CSSProperties;
  className?: string;
  disabled?: boolean;
  draggable?: boolean;
}

export const Link = (props: LinkProps) => {
  const navigate = useNavigate();
  return props.disabled
    ? <a {...props} />
    : <a {...props}
      href={props.to}
      onClick={
        (e: React.MouseEvent<HTMLAnchorElement>) => {
          e.preventDefault();
          const { onClick, to } = props;
          to == Path.designer() ? navigateToMap(navigate) : navigate(to);
          onClick?.(e);
        }} />;
};
