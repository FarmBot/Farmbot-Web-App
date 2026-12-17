import React from "react";
import { Button, Classes, MenuItem, Alignment } from "@blueprintjs/core";
import { Select, ItemRenderer } from "@blueprintjs/select";
import { DropDownItem } from "./fb_select";
import { t } from "../i18next_wrapper";

const SelectComponent = Select.ofType<DropDownItem>();

export interface FilterSearchProps {
  items: DropDownItem[];
  selectedItem: DropDownItem;
  onChange: (item: DropDownItem) => void;
  nullChoice: DropDownItem;
  itemListFilter?: (items: DropDownItem[], query: string) => DropDownItem[];
  matchTargetWidth?: boolean;
  usePortal?: boolean;
  title?: string;
}

interface State {
  item?: DropDownItem | undefined;
  query?: string;
  resetOnSelect?: boolean;
}

export class FilterSearch
  extends React.Component<FilterSearchProps, Partial<State>> {

  public state: State = {
    item: this.props.selectedItem,
    resetOnSelect: false,
  };

  render() {
    const { item, query = "", ...flags } = this.state;
    const items = this.props.itemListFilter
      ? this.props.itemListFilter(this.props.items, query)
      : this.props.items;
    return <SelectComponent
      {...flags}
      items={items}
      itemListPredicate={filterItems}
      itemRenderer={this.default}
      noResults={<MenuItem disabled text={t("No results.")} />}
      onItemSelect={this.handleValueChange}
      onQueryChange={this.handleQueryChange}
      popoverTargetProps={{ title: this.props.title }}
      popoverProps={{
        popoverClassName: [
          "filter-search-popover",
          Classes.MINIMAL,
          !query && items.length < 4 ? "few-items" : "",
        ].join(" "),
        modifiers: { offset: { options: { offset: [0, 0] } } },
        matchTargetWidth: this.props.matchTargetWidth,
        usePortal: this.props.usePortal,
      }}>
      <i className="fa fa-caret-down fa-md" />
      <Button
        alignText={Alignment.START}
        text={item ? item.label : t("(No selection)")} />
    </SelectComponent>;
  }

  styleFor(item: Partial<DropDownItem>): string {
    const styles = ["filter-search-item"];
    if (Object.is(item, this.props.nullChoice)) {
      styles.push("filter-search-item-none");
    }
    if (item.heading) {
      styles.push("filter-search-heading-item");
    }
    return styles.join(" ");
  }

  private default: ItemRenderer<DropDownItem | undefined> =
    (item, params) => {
      const { handleClick, index } = params;
      const i: Partial<DropDownItem> = item || { label: "" };
      return <MenuItem
        className={this.styleFor(i)}
        key={index + (i.label || "")}
        onClick={handleClick}
        text={`${i.label}`} />;
    };

  private handleValueChange = (item: DropDownItem | undefined) => {
    if (item && !item.heading) {
      this.props.onChange(item);
      this.setState({ item });
    }
  };

  private handleQueryChange = (query: string) => {
    this.setState({ query });
  };

}

export const filterItems = (query: string, items: DropDownItem[]) => {
  const term = query.toLowerCase().replace(/s$/, "");
  const headings = new Set<string | undefined>();
  const matches = items.filter(item => {
    if (item.heading) { return true; }
    const label = `${item.headingId || ""}: ${item.label}`;
    if (!label.toLowerCase().includes(term)) { return false; }
    headings.add(item.headingId);
    return true;
  });
  return matches.filter(item => !item.heading || headings.has(item.headingId));
};
