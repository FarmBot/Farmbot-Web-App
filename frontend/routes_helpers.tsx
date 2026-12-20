import React from "react";
import { urlFriendly } from "./util/urls";
import { noop } from "lodash";
import { NavigateFunction, useLocation, useNavigate } from "react-router";

export const NavigationContext = React.createContext<NavigateFunction>(noop);

export function NavigationProvider(props: { children: React.ReactNode }) {
  const navigate = useNavigate();
  return <NavigationContext.Provider value={navigate}>
    {props.children}
  </NavigationContext.Provider>;
}

interface NamedResource {
  uuid: string;
  body: { name: string };
}

// Resolve once per navigation. A rename in progress must keep its editor.
export const useEditorSelection = (
  current: NamedResource | undefined,
  resources: () => NamedResource[],
  select: (uuid: string | undefined) => void,
) => {
  const { pathname } = useLocation();
  const [opened, setOpened] = React.useState<string>();
  const slug = pathname.split("/").pop();
  const target = opened == pathname
    || (current && urlFriendly(current.body.name) == slug)
    ? current
    : resources().find(r => urlFriendly(r.body.name) == slug);
  const ready = target?.uuid == current?.uuid;
  if (ready && opened != pathname) { setOpened(pathname); }
  React.useLayoutEffect(() => {
    if (!ready) { select(target?.uuid); }
  }, [ready, select, target]);
  return ready;
};
