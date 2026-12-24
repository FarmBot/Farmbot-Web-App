import React from "react";
import { DropDownItem } from "./fb_select";
import { FilterSearch } from "./filter_search";
import { equals } from "../util";

export interface FBSelectProps {
  /** Value to show. */
  selectedItem: Readonly<DropDownItem> | undefined;
  /** Notifies component user that something was clicked. */
  onChange(selection: DropDownItem): void;
  /** All possible select options. */
  list: DropDownItem[];
  /** Allow user to select no value. */
  allowEmpty?: boolean;
  /** Extra class names to add. */
  extraClass?: string;
  /** Custom label for NULL_CHOICE instead of "None". */
  customNullLabel?: string;
  /** Optionally filter the list with access to the current search query. */
  itemListFilter?: (items: DropDownItem[], query: string) => DropDownItem[];
  /** Match the open menu width to the select target width. */
  matchTargetWidth?: boolean;
  usePortal?: boolean;
  title?: string;
}

export class FBSelect extends React.Component<FBSelectProps, {}> {

  NULL_CHOICE = Object.freeze({
    label: this.props.customNullLabel || "None",
    value: "",
    isNull: true
  } as DropDownItem);

  get item() { return this.props.selectedItem || this.NULL_CHOICE; }
  get list() {
    if (this.props.allowEmpty) {
      return this.props.list.concat(this.NULL_CHOICE);
    } else {
      return this.props.list;
    }
  }

  /** Always call the latest `onChange` prop. `shouldComponentUpdate` ignores
   * function props, so passing `this.props.onChange` straight through would
   * leave FilterSearch with the callback from an earlier render. */
  onChange = (selection: DropDownItem) => this.props.onChange(selection);

  shouldComponentUpdate(nextProps: FBSelectProps) {
    return this.props.itemListFilter !== nextProps.itemListFilter ||
      !equals(this.props, nextProps);
  }

  // The props comparison skips callbacks. Read the current one on selection.
  private onChange = (item: DropDownItem) => this.props.onChange(item);

  render() {
    const { extraClass } = this.props;
    return <div className={[
      "filter-search",
      extraClass ? extraClass : "",
      this.item.warn ? "warning" : "",
    ].join(" ")}>
      <FilterSearch
        selectedItem={this.item}
        items={this.list}
        itemListFilter={this.props.itemListFilter}
        matchTargetWidth={this.props.matchTargetWidth}
        onChange={this.onChange}
        usePortal={this.props.usePortal}
        nullChoice={this.NULL_CHOICE}
        title={this.props.title} />
    </div>;
  }
}
