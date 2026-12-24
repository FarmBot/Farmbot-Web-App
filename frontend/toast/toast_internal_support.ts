import { uuid } from "farmbot";
import { Actions } from "../constants";
import { store } from "../redux/store";
import { CreateToastOnceProps } from "./interfaces";

export const createToastOnce = (props: CreateToastOnceProps) => {
  const { message, fallbackLogger } = props;
  setTimeout(() => {
    // Check at dispatch time so messages queued together see each other.
    if (Object.values(store.getState().app.toasts)
      .some(toast => toast.message == message)) {
      (fallbackLogger || console.log)(message);
      return;
    }
    store.dispatch({
      type: Actions.CREATE_TOAST, payload: {
        ...props,
        id: `${props.idPrefix}-toast-${uuid()}`
      }
    });
  });
};
