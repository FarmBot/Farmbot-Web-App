import React from "react";
import { BlurableInput, MarkedSlider } from "../../ui";
import { offsetTime } from "../../farm_events/edit_fe_form";
import moment from "moment";
import {
  formatDateField, formatTimeField,
} from "../../farm_events/map_state_to_props_add_edit";
import { t } from "../../i18next_wrapper";
import { setWebAppConfigValues } from "./actions";
import {
  StringValueUpdate, ImageFilterMenuProps, ImageFilterMenuState,
} from "./interfaces";
import { StringSetting } from "../../session_keys";
import { TaggedImage } from "farmbot";
import { getModifiedClassNameDefaultFalse } from "../../settings/default_values";

export class ImageFilterMenu
  extends React.Component<ImageFilterMenuProps, ImageFilterMenuState> {
  state: ImageFilterMenuState = {};

  componentDidMount() {
    this.updateState();
  }

  get sliderValue() {
    const { newestDate, toOldest } = this.imageAgeInfo;
    const offset = this.state.beginDate
      ? Math.abs(moment.utc(this.state.beginDate)
        .diff(moment.utc(newestDate), "days"))
      : 0;
    return toOldest - offset;
  }

  setValues = (update: StringValueUpdate) => {
    Object.entries(update).map(([key, value]) => {
      switch (key) {
        case StringSetting.photo_filter_begin:
          value
            ? this.setState({
              beginDate: formatDateField(value, this.props.timeSettings),
              beginTime: formatTimeField(value, this.props.timeSettings),
            })
            : this.setState({ beginDate: undefined, beginTime: undefined });
          break;
        case StringSetting.photo_filter_end:
          value
            ? this.setState({
              endDate: formatDateField(value, this.props.timeSettings),
              endTime: formatTimeField(value, this.props.timeSettings),
            })
            : this.setState({ endDate: undefined, endTime: undefined });
          break;
      }
    });
    this.props.dispatch(setWebAppConfigValues(update));
  };

  updateState = () => {
    const { getConfigValue, timeSettings } = this.props;
    const beginDatetime = getConfigValue(StringSetting.photo_filter_begin);
    const endDatetime = getConfigValue(StringSetting.photo_filter_end);
    this.setState({
      beginDate: beginDatetime
        ? formatDateField(beginDatetime.toString(), timeSettings)
        : undefined,
      beginTime: beginDatetime
        ? formatTimeField(beginDatetime.toString(), timeSettings)
        : undefined,
      endDate: endDatetime
        ? formatDateField(endDatetime.toString(), timeSettings)
        : undefined,
      endTime: endDatetime
        ? formatTimeField(endDatetime.toString(), timeSettings)
        : undefined,
    });
  };

  setDatetime = (datetime: keyof ImageFilterMenuState) => {
    return (e: React.SyntheticEvent<HTMLInputElement>) => {
      const input = e.currentTarget.value;
      this.setState({ [datetime]: input });
      const { beginDate, beginTime, endDate, endTime } = this.state;
      const { timeSettings } = this.props;
      let value = undefined;
      switch (datetime) {
        case "beginDate":
          if (input) {
            value = offsetTime(input, beginTime || "00:00", timeSettings);
          }
          this.setValues({ photo_filter_begin: value });
          break;
        case "beginTime":
          if (beginDate) {
            value = offsetTime(beginDate, input, timeSettings);
            this.setValues({ photo_filter_begin: value });
          }
          break;
        case "endDate":
          if (input) {
            value = offsetTime(input, endTime || "00:00", timeSettings);
          }
          this.setValues({ photo_filter_end: value });
          break;
        case "endTime":
          if (endDate) {
            value = offsetTime(endDate, input, timeSettings);
            this.setValues({ photo_filter_end: value });
          }
          break;
      }
    };
  };

  get imageAgeInfo() {
    const { newestDate, toOldest } = this.props.imageAgeInfo;
    if (!newestDate) { return { newestDate: "", toOldest }; }
    // Compare device calendar dates without introducing browser-local time.
    const newest = moment.utc(formatDateField(newestDate,
      this.props.timeSettings));
    const begin = moment.utc(this.state.beginDate || newest.format("YYYY-MM-DD"));
    const end = begin.isAfter(newest)
      ? begin.clone().add(1, "days")
      : newest;
    const oldest = newest.clone().subtract(toOldest, "days");
    const start = begin.isBefore(oldest)
      ? begin
      : oldest;
    return {
      newestDate: end.format("YYYY-MM-DD"),
      toOldest: end.diff(start, "days"),
    };
  }

  sliderChange = (slider: number) => {
    this.setState({ slider: undefined });
    const { newestDate, toOldest } = this.imageAgeInfo;
    if (!newestDate) { return; }
    const day = moment.utc(newestDate).subtract(toOldest - slider, "days")
      .format("YYYY-MM-DD");
    this.setSingleDay(day);
  };

  /** Select a calendar date in the device's UTC offset. */
  setSingleDay = (date: string) => {
    const begin = offsetTime(date, "00:00", this.props.timeSettings);
    const nextDay = moment.utc(date).add(1, "days").format("YYYY-MM-DD");
    const end = offsetTime(nextDay, "00:00", this.props.timeSettings);
    this.setValues({ photo_filter_begin: begin, photo_filter_end: end });
  };

  dateStep = (direction: 1 | -1) => () => {
    const date = this.state.beginDate
      || formatDateField(moment().toISOString(), this.props.timeSettings);
    const day = moment.utc(date).add(direction, "days").format("YYYY-MM-DD");
    this.setSingleDay(day);
  };

  oldest = () => {
    const { newestDate, toOldest } = this.props.imageAgeInfo;
    if (!newestDate) { return; }
    const oldest = moment.utc(formatDateField(newestDate, this.props.timeSettings))
      .subtract(toOldest + 1, "days").format("YYYY-MM-DD");
    this.setSingleDay(oldest);
  };

  newest = () => {
    const date = this.props.imageAgeInfo.newestDate || moment().toISOString();
    this.setSingleDay(formatDateField(date, this.props.timeSettings));
  };

  renderLabel = (day: number) => {
    const { newestDate, toOldest } = this.imageAgeInfo;
    return moment.utc(newestDate)
      .subtract(toOldest - day, "days")
      .format("MMM-D");
  };

  get labelStepSize() {
    return Math.max(Math.round(this.imageAgeInfo.toOldest / 5), 1);
  }

  get imageOffset() {
    const { newestDate, toOldest } = this.imageAgeInfo;
    const midnight = moment.utc(newestDate)
      .utcOffset(this.props.timeSettings.utcOffset, true).valueOf();
    const day = 24 * 60 * 60 * 1000;
    return (image: TaggedImage) => toOldest - Math.abs(
      Math.floor((Date.parse(image.body.created_at) - midnight) / day));
  }

  render() {
    const { beginDate, beginTime, endDate, endTime } = this.state;
    return <div className={"image-filter-menu"}>
      <table>
        <thead>
          <tr>
            <th />
            <th>
              <i className={"fa fa-step-backward fb-icon-button invert"}
                onClick={this.oldest} />
              {beginDate &&
                <i className={"fa fa-caret-left fb-icon-button invert"}
                  onClick={this.dateStep(-1)} />}
              <label>{t("Date")}</label>
              {beginDate &&
                <i className={"fa fa-caret-right fb-icon-button invert"}
                  onClick={this.dateStep(1)} />}
              <i className={"fa fa-step-forward fb-icon-button invert"}
                onClick={this.newest} />
            </th>
            <th><label>{t("Time")}</label></th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>
              <label>{t("Newer than")}</label>
            </td>
            <td>
              <BlurableInput
                type="date"
                name="beginDate"
                className={getModifiedClassNameDefaultFalse(beginDate)}
                value={beginDate || ""}
                allowEmpty={true}
                onCommit={this.setDatetime("beginDate")} />
            </td>
            <td>
              <BlurableInput
                type="time"
                name="beginTime"
                className={getModifiedClassNameDefaultFalse(beginTime)}
                value={beginTime || ""}
                allowEmpty={true}
                disabled={!beginDate}
                onCommit={this.setDatetime("beginTime")} />
            </td>
          </tr>
          <tr>
            <td>
              <label>{t("Older than")}</label>
            </td>
            <td>
              <BlurableInput
                type="date"
                name="endDate"
                className={getModifiedClassNameDefaultFalse(endDate)}
                value={endDate || ""}
                allowEmpty={true}
                onCommit={this.setDatetime("endDate")} />
            </td>
            <td>
              <BlurableInput
                type="time"
                name="endTime"
                className={getModifiedClassNameDefaultFalse(endTime)}
                value={endTime || ""}
                allowEmpty={true}
                disabled={!endDate}
                onCommit={this.setDatetime("endTime")} />
            </td>
          </tr>
        </tbody>
      </table>
      {this.imageAgeInfo.newestDate !== "" &&
        <MarkedSlider
          min={-1}
          max={this.imageAgeInfo.toOldest}
          labelStepSize={this.labelStepSize}
          value={this.state.slider || this.sliderValue}
          onChange={slider => this.setState({ slider })}
          onRelease={this.sliderChange}
          labelRenderer={this.renderLabel}
          items={this.props.images}
          itemValue={this.imageOffset} />}
    </div>;
  }
}
