import React from "react";
import { Button, Classes, Menu, MenuItem, Alignment } from "@blueprintjs/core";
import {
  Select, ItemRenderer, ItemListRendererProps, ItemListRenderer,
} from "@blueprintjs/select";
import { chunk } from "lodash";
import { useInventoryPage } from "../farm_designer/inventory_list";
import { DropDownItem } from "./fb_select";
import { t } from "../i18next_wrapper";

const SelectComponent = Select.ofType<DropDownItem>();

const PAGE_SIZE = 50;
type MenuPageProps = Pick<ItemListRendererProps<DropDownItem>,
  "activeItem" | "renderItem" | "items"> & { start: number };

const MenuPage = ({ items, start, activeItem, renderItem }: MenuPageProps) => {
  const required = start == 0 || items.some(item => item === activeItem);
  const { ref, loaded } = useInventoryPage<HTMLLIElement>(
    required, `.${Classes.MENU}`);
  if (loaded) {
    return <>{items.map((item, i) => renderItem(item, start + i))}</>;
  }
  // Reserve the same menu width before the rows mount, including wide labels.
  // Blueprint rows are 30px high. Section headings add a 1px border.
  const height = 30 * items.length + items.filter(item => item.heading).length;
  return <li ref={ref} aria-hidden={true} className={Classes.MENU_ITEM}
    style={{
      height, whiteSpace: "pre-line", overflowWrap: "anywhere", overflow: "hidden",
      visibility: "hidden", paddingLeft: "1rem",
    }}>
    {items.map(item => item.label).join("\n")}
  </li>;
};

const renderMenu: ItemListRenderer<DropDownItem> = props =>
  <Menu role="listbox" {...props.menuProps} ulRef={props.itemsParentRef}>
    {props.filteredItems.length
      ? chunk(props.filteredItems, PAGE_SIZE).map((items, i) =>
        <MenuPage key={i} start={i * PAGE_SIZE} items={items}
          activeItem={props.activeItem} renderItem={props.renderItem} />)
      : <MenuItem disabled text={t("No results.")} />}
  </Menu>;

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

  componentDidUpdate(prevProps: FilterSearchProps) {
    const prev = prevProps.selectedItem;
    const next = this.props.selectedItem;
    if (prev?.value !== next?.value || prev?.label !== next?.label) {
      this.setState({ item: next });
    }
  }

  render() {
    const { item, query = "", ...flags } = this.state;
    const items = this.props.itemListFilter
      ? this.props.itemListFilter(this.props.items, query)
      : this.props.items;
    return <SelectComponent
      {...flags}
      items={items}
      itemDisabled={"heading"}
      itemListPredicate={filterItems}
      itemListRenderer={items.length > PAGE_SIZE ? renderMenu : undefined}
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
        id={params.id}
        ref={params.ref}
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
