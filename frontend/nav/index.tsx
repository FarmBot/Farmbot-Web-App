import React from "react";
import { connect, shallowEqual, useSelector } from "react-redux";
import { NavBarProps, NavBarState } from "./interfaces";
import { EStopButton } from "./e_stop_btn";
import { Popover } from "../ui";
import { updatePageInfo, validFbosConfig, validFwConfig } from "../util";
import { equalExceptBotProgress, validBotLocationData } from "../util/location";
import { NavLinks } from "./nav_links";
import { demoAccountLog, TickerList } from "./ticker_list";
import { MobileMenu } from "./mobile_menu";
import { Position } from "@blueprintjs/core";
import { ErrorBoundary } from "../error_boundary";
import { t } from "../i18next_wrapper";
import { Connectivity } from "../devices/connectivity/connectivity";
import { connectivityData } from "../devices/connectivity/generate_data";
import { DiagnosisSaucer } from "../devices/connectivity/diagnosis";
import { maybeSetTimezone } from "../devices/timezones/guess_timezone";
import { BooleanSetting } from "../session_keys";
import { ReadOnlyIcon } from "../read_only_mode";
import { forceOnline, isBotOnlineFromState } from "../devices/must_be_online";
import { isDemoUser, saveDemoMachine } from "../demo/machine_state";
import {
  demoMovementActive, getDemoMovementPosition,
} from "../demo/lua_runner/movement";
import { setupProgressString } from "../wizard/data";
import { lastSeenNumber } from "../settings/fbos_settings/last_seen_row";
import { Path } from "../internal_urls";
import {
  botPositionLabel,
} from "../farm_designer/map/layers/farmbot/bot_position_label";
import { jobNameLookup, JobsAndLogs, sortJobs } from "../devices/jobs";
import { round, uniq } from "lodash";
import { ControlsPanel, ControlsPanelProps } from "../controls/controls";
import { getImageJobs } from "../photos/state_to_props";
import { Actions } from "../constants";
import { PopupsState, Everything, TimeSettings } from "../interfaces";
import { Panel, setPanelOpen, TAB_ICON } from "../farm_designer/panel_header";
import { movementPercentRemaining } from "../farm_designer/move_to";
import { isMobile } from "../screen_size";
import { NavigationContext } from "../routes_helpers";
import {
  showTimeTravelButton, TimeTravelContent, TimeTravelTarget,
} from "../three_d_garden/time_travel";
import { NavigateFunction } from "react-router";
import {
  maybeFetchUser,
  maybeGetTimeSettings,
  getDeviceAccountSettings,
  selectAllWizardStepResults,
  selectAllTelemetry,
  selectAllPeripherals,
  selectAllSequences,
  selectAllWebcamFeeds,
} from "../resources/selectors";
import { getWebAppConfigValue } from "../config_storage/actions";
import { takeSortedLogs } from "../logs/state_to_props";
import { getFirmwareConfig, getFbosConfig } from "../resources/getters";
import { getAllAlerts } from "../messages/state_to_props";
import { getEnv } from "../farmware/state_to_props";
import {
  sourceFbosConfigValue, sourceFwConfigValue,
} from "../settings/source_config_value";
import { ResourceIndex } from "../resources/interfaces";
import { getFwHardwareValue } from "../settings/firmware/firmware_hardware_support";
import { filterAlerts } from "../messages/alerts";
import { BotState } from "../devices/interfaces";
import { Alert, TaggedTelemetry } from "farmbot";
import { PingDictionary } from "../devices/connectivity/qos";
import {
  commandPaletteShortcut, openCommandPalette,
} from "../command_palette";
import { preloadDemoMovementActions } from "../devices/actions";

const createCachedSelector =
  <Input, Output>(selector: (input: Input) => Output) => {
    let lastInput: Input | undefined = undefined;
    let lastOutput: Output | undefined = undefined;
    return (input: Input): Output => {
      if (input === lastInput && lastOutput !== undefined) {
        return lastOutput;
      }
      lastInput = input;
      lastOutput = selector(input);
      return lastOutput;
    };
  };

const cachedTimeSettings =
  createCachedSelector((index: ResourceIndex): TimeSettings =>
    maybeGetTimeSettings(index));
const cachedUser =
  createCachedSelector((index: ResourceIndex) => maybeFetchUser(index));
const cachedLogs =
  createCachedSelector((index: ResourceIndex) => takeSortedLogs(250, index));
const cachedFirmwareConfig = createCachedSelector((index: ResourceIndex) =>
  validFwConfig(getFirmwareConfig(index)));
const cachedAlerts =
  createCachedSelector((resources: Everything["resources"]) =>
    getAllAlerts(resources));
const cachedEnv = createCachedSelector((index: ResourceIndex) => getEnv(index));
const cachedWizardStepResults =
  createCachedSelector((index: ResourceIndex) =>
    selectAllWizardStepResults(index));
const cachedTelemetry =
  createCachedSelector((index: ResourceIndex) => selectAllTelemetry(index));
const cachedFeeds =
  createCachedSelector((index: ResourceIndex) => selectAllWebcamFeeds(index));
const cachedPeripherals =
  createCachedSelector((index: ResourceIndex) =>
    uniq(selectAllPeripherals(index)));
const cachedSequences =
  createCachedSelector((index: ResourceIndex) => selectAllSequences(index));

const cachedNavBot = (() => {
  let lastBot: BotState | undefined = undefined;
  let lastResult: BotState | undefined = undefined;
  // eslint-disable-next-line complexity
  return (bot: BotState): BotState => {
    if (lastBot
      && lastResult
      && bot.connectivity.uptime["bot.mqtt"]?.state
      === lastBot.connectivity.uptime["bot.mqtt"]?.state
      && bot.statusStash === lastBot.statusStash
      && bot.stepSize === lastBot.stepSize
      && bot.osUpdateVersion === lastBot.osUpdateVersion
      && bot.minOsFeatureData === lastBot.minOsFeatureData
      && bot.osReleaseNotes === lastBot.osReleaseNotes
      && bot.dirty === lastBot.dirty
      && bot.hardware === lastBot.hardware
      && bot.isUpdating === lastBot.isUpdating
      && bot.consistent === lastBot.consistent
      && bot.needVersionCheck === lastBot.needVersionCheck
      && bot.alreadyToldUserAboutMalformedMsg
      === lastBot.alreadyToldUserAboutMalformedMsg
      && bot.demoQueueLength === lastBot.demoQueueLength) {
      lastBot = bot;
      return lastResult;
    }
    lastBot = bot;
    lastResult = bot;
    return bot;
  };
})();

// Only panel links, grid cancellation and time travel read designer state.
// Keep inventory hovers local to the list and garden.
const sameNavResources = (next: Everything, prev: Everything) => {
  const { index, loaded, consumers } = next.resources;
  const before = prev.resources;
  const designer = consumers.farm_designer;
  const previous = before.consumers.farm_designer;
  return designer !== previous &&
    index === before.index && loaded === before.loaded &&
    designer.panelOpen === previous.panelOpen &&
    designer.gridPlanting === previous.gridPlanting &&
    designer.threeDTime === previous.threeDTime &&
    shallowEqual({ ...consumers, farm_designer: previous }, before.consumers) &&
    shallowEqual({ ...next, resources: before }, prev);
};

// The jobs table needs all jobs. Move controls only show photo uploads.
const samePanelJobs = (next: Everything, prev: Everything) => {
  const { popups } = next.app;
  const jobs = next.bot.hardware.jobs;
  const previous = prev.bot.hardware.jobs;
  return jobs === previous || (!popups.jobs && (!popups.controls ||
    shallowEqual(getImageJobs(jobs), getImageJobs(previous))));
};

// The live readouts and controls subscribe to coordinates and progress directly.
export const navStateEqual = (next: Everything, prev: Everything) =>
  next === prev || sameNavResources(next, prev) ||
  (equalExceptBotProgress(next, prev) && samePanelJobs(next, prev));

const navOptions = { areStatesEqual: navStateEqual };

interface TickerListPropsFromState {
  dispatch: Function;
  logs: ReturnType<typeof cachedLogs>;
  timeSettings: TimeSettings;
  getConfigValue: ReturnType<typeof getWebAppConfigValue>;
  botOnline: boolean;
  lastSeen: number;
}

const mapTickerListStateToProps =
  (props: Everything): TickerListPropsFromState => {
    const { index } = props.resources;
    const logs = cachedLogs(index);
    return {
      dispatch: props.dispatch,
      logs: logs.concat(forceOnline() ? [demoAccountLog()] : []),
      timeSettings: cachedTimeSettings(index),
      getConfigValue: getWebAppConfigValue(() => props),
      botOnline: isBotOnlineFromState(props.bot),
      lastSeen: lastSeenNumber({
        bot: props.bot,
        device: getDeviceAccountSettings(index),
      }),
    };
  };

const ConnectedTickerList =
  connect(mapTickerListStateToProps, undefined, undefined, navOptions)(
    TickerList);

interface ConnectionStatusProps {
  bot: BotState;
  dispatch: Function;
  device: ReturnType<typeof getDeviceAccountSettings>;
  pings: PingDictionary;
  alerts: Alert[];
  apiFirmwareValue: ReturnType<typeof getFwHardwareValue>;
  telemetry: TaggedTelemetry[];
  metricPanelState: Everything["app"]["metricPanelState"];
  timeSettings: TimeSettings;
  isOpen: boolean;
}

const mapConnectionStatusStateToProps =
  (props: Everything): ConnectionStatusProps => {
    const { resources } = props;
    const { index } = resources;
    return {
      bot: props.bot,
      dispatch: props.dispatch,
      device: getDeviceAccountSettings(index),
      pings: props.bot.connectivity.pings,
      alerts: cachedAlerts(resources),
      apiFirmwareValue: getFwHardwareValue(getFbosConfig(index)),
      telemetry: cachedTelemetry(index),
      metricPanelState: props.app.metricPanelState,
      timeSettings: cachedTimeSettings(index),
      isOpen: props.app.popups.connectivity,
    };
  };

const ConnectionStatus = (props: ConnectionStatusProps) => {
  React.useEffect(() => {
    if (forceOnline()) {
      props.dispatch({
        type: Actions.DEMO_SET_STATE,
        payload: undefined,
      });
      preloadDemoMovementActions();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const data = connectivityData({
    bot: props.bot,
    device: props.device,
    apiFirmwareValue: props.apiFirmwareValue,
  });
  const { sync_status } = props.bot.hardware.informational_settings;
  return <div className={"connection-status-popover nav-popup-button-wrapper"}>
    <ErrorBoundary>
      <Popover position={Position.BOTTOM_RIGHT}
        portalClassName={"nav-popover-portal connectivity-popover-portal"}
        popoverClassName={"connectivity-popover"}
        isOpen={props.isOpen}
        enforceFocus={false}
        target={<button type="button"
          className={`connectivity-button ${props.isOpen ? "hover" : ""}`}
          onClick={() => props.dispatch({
            type: Actions.TOGGLE_POPUP,
            payload: "connectivity",
          })}
          aria-expanded={props.isOpen}>
          <DiagnosisSaucer {...data.flags}
            className={"nav"}
            syncStatus={sync_status} />
          {!isMobile() && <p>{props.device.body.name || t("FarmBot")}</p>}
        </button>}
        content={<ErrorBoundary>
          <Connectivity
            bot={props.bot}
            rowData={data.rowData}
            flags={data.flags}
            dispatch={props.dispatch}
            device={props.device}
            pings={props.pings}
            alerts={props.alerts}
            apiFirmwareValue={props.apiFirmwareValue}
            telemetry={props.telemetry}
            metricPanelState={props.metricPanelState}
            timeSettings={props.timeSettings} />
        </ErrorBoundary>} />
    </ErrorBoundary>
  </div>;
};

const ConnectedConnectionStatus =
  connect(mapConnectionStatusStateToProps, undefined, undefined, navOptions)(
    ConnectionStatus);

export function mapStateToProps(props: Everything): NavBarProps {
  const { resources } = props;
  const { index } = resources;
  const webAppConfigValue = getWebAppConfigValue(() => props);
  const firmwareConfig = cachedFirmwareConfig(index);
  const alerts = cachedAlerts(resources);
  return {
    logs: cachedLogs(index),
    bot: cachedNavBot(props.bot),
    user: cachedUser(index),
    dispatch: props.dispatch,
    timeSettings: cachedTimeSettings(index),
    getConfigValue: webAppConfigValue,
    sourceFwConfig: sourceFwConfigValue(firmwareConfig,
      props.bot.hardware.mcu_params),
    sourceFbosConfig: sourceFbosConfigValue(
      validFbosConfig(getFbosConfig(index)),
      props.bot.hardware.configuration),
    firmwareConfig,
    resources: index,
    device: getDeviceAccountSettings(index),
    alertCount: alerts.filter(filterAlerts).length,
    apiFirmwareValue: getFwHardwareValue(getFbosConfig(index)),
    authAud: props.auth?.token.unencoded.aud,
    wizardStepResults: cachedWizardStepResults(index),
    helpState: resources.consumers.help,
    appState: props.app,
    menuOpen: resources.consumers.sequences.menuOpen,
    env: cachedEnv(index),
    feeds: cachedFeeds(index),
    peripherals: cachedPeripherals(index),
    sequences: cachedSequences(index),
    designer: resources.consumers.farm_designer,
  };
}

const LiveCoordinates = ({ demoDevice }: {
  demoDevice?: NavBarProps["device"]["body"];
}) => {
  const location = useSelector((s: Everything) => s.bot.hardware.location_data);
  const busy = useSelector((s: Everything) =>
    s.bot.hardware.informational_settings.busy);
  const movement = useSelector((state: Everything) => state.app.movement);
  const current = validBotLocationData(location).position;
  const { x, y, z } = current;
  const id = demoDevice?.id;
  const mounted_tool_id = demoDevice?.mounted_tool_id;
  React.useEffect(() => {
    if (id && !busy) { saveDemoMachine({ id, mounted_tool_id }, { x, y, z }); }
  }, [id, mounted_tool_id, busy, x, y, z]);
  React.useEffect(() => {
    if (!id) { return; }
    // A refresh mid-move should use the latest rendered frame.
    const saveMovement = () => {
      const position = demoMovementActive() && getDemoMovementPosition();
      if (position) { saveDemoMachine({ id, mounted_tool_id }, position); }
    };
    const onVisibilityChange = () => document.hidden && saveMovement();
    window.addEventListener("pagehide", saveMovement);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.removeEventListener("pagehide", saveMovement);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [id, mounted_tool_id]);
  const remaining = movementPercentRemaining(current, movement);
  return <>
    <p>{botPositionLabel(current, { rounded: true })}</p>
    {!!remaining && busy &&
      <div className={"movement-progress"} style={{ width: `${remaining}%` }} />}
  </>;
};

const LiveControls = (props: ControlsPanelProps) => {
  const location_data = useSelector((s: Everything) => s.bot.hardware.location_data);
  const bot = {
    ...props.bot, hardware: { ...props.bot.hardware, location_data },
  };
  return <ControlsPanel {...props} bot={bot} />;
};

const LiveJobProgress = () => {
  const jobs = useSelector((state: Everything) => state.bot.hardware.jobs);
  const sortedJobs = sortJobs(jobs).active;
  const jobActive = sortedJobs.length > 0;
  const job = jobActive ? sortedJobs[0] : undefined;
  const isPercent = job?.unit == "percent";
  const percent = isPercent ? round(job.percent, 1) : "";
  const activeText = !isMobile() ? jobNameLookup(job) : "";
  const inactiveText = !isMobile() ? t("Idle") : t("jobs");
  const jobProgress = isPercent ? `${percent}%` : "";
  return <>
    <i className={"fa fa-history"} />
    {!isMobile() &&
      <div className={"nav-job-info"}>
        <p className={"title"}>{jobActive ? activeText : inactiveText}</p>
        {jobActive &&
          <p className={"jobs-button-progress-text"}>{jobProgress}</p>}
      </div>}
    {jobActive && <div className={"jobs-button-progress-bar"}
      style={{ width: jobProgress }} />}
  </>;
};

export class RawNavBar extends React.Component<NavBarProps, NavBarState> {
  state: NavBarState = {
    mobileMenuOpen: false,
  };

  componentDidMount = () => {
    const { device } = this.props;
    device && maybeSetTimezone(this.props.dispatch, device);
  };

  static contextType = NavigationContext;
  context!: React.ContextType<typeof NavigationContext>;
  navigate: NavigateFunction = url => { this.context?.(url as string); };

  get isStaff() { return this.props.authAud == "staff"; }

  get logs() {
    return this.props.logs.concat(forceOnline() ? [demoAccountLog()] : []);
  }

  toggleMobileMenu = () =>
    this.setState({ mobileMenuOpen: !this.state.mobileMenuOpen });

  closeMobileMenu = () => {
    if (this.state.mobileMenuOpen) {
      this.setState({ mobileMenuOpen: false });
    }
  };

  ReadOnlyStatus = () =>
    <ReadOnlyIcon locked={!!this.props.getConfigValue(
      BooleanSetting.user_interface_read_only_mode)} />;

  togglePopup = (payload: keyof PopupsState) => () =>
    this.props.dispatch({ type: Actions.TOGGLE_POPUP, payload });

  TimeTravel = () => {
    const isOpen = this.props.appState.popups.timeTravel;
    const threeDGarden = !!this.props.getConfigValue(BooleanSetting.three_d_garden);
    const common = {
      device: this.props.device.body,
      threeDGarden,
      designer: this.props.designer,
    };
    if (!showTimeTravelButton(threeDGarden)) { return; }
    return <div className={"nav-popup-button-wrapper"}>
      <Popover position={Position.BOTTOM_RIGHT}
        portalClassName={"nav-popover-portal"}
        isOpen={isOpen}
        enforceFocus={false}
        target={<TimeTravelTarget {...common}
          timeSettings={this.props.timeSettings}
          isOpen={isOpen}
          click={this.togglePopup("timeTravel")} />}
        content={<TimeTravelContent {...common}
          dispatch={this.props.dispatch} />} />
    </div>;
  };

  Coordinates = () => {
    const { hardware } = this.props.bot;
    const isOpen = this.props.appState.popups.controls;
    return <div className={"nav-popup-button-wrapper"}>
      <Popover position={Position.BOTTOM_RIGHT}
        portalClassName={"nav-popover-portal controls-popover-portal"}
        popoverClassName={"controls-popover"}
        isOpen={isOpen}
        enforceFocus={false}
        target={<button type="button"
          className={`nav-coordinates ${isOpen ? "hover" : ""}`}
          onClick={this.togglePopup("controls")}
          title={t("FarmBot position (X, Y, Z)")}
          aria-expanded={isOpen}>
          <img
            src={TAB_ICON[Panel.Controls]}
            alt={t("controls icon")} />
          <LiveCoordinates demoDevice={isDemoUser(this.props.user?.body.email)
            ? this.props.device.body
            : undefined} />
        </button>}
        content={<LiveControls
          dispatch={this.props.dispatch}
          appState={this.props.appState}
          bot={this.props.bot}
          getConfigValue={this.props.getConfigValue}
          sourceFwConfig={this.props.sourceFwConfig}
          env={this.props.env}
          firmwareHardware={this.props.apiFirmwareValue}
          logs={this.props.logs}
          feeds={this.props.feeds}
          peripherals={this.props.peripherals}
          sequences={this.props.sequences}
          resources={this.props.resources}
          menuOpen={this.props.menuOpen}
          firmwareSettings={this.props.firmwareConfig || hardware.mcu_params}
        />} />
    </div>;
  };

  EstopButton = () =>
    <div className={"e-stop-btn"}>
      <EStopButton
        bot={this.props.bot}
        forceUnlock={!!this.props.getConfigValue(
          BooleanSetting.disable_emergency_unlock_confirmation)} />
    </div>;

  SetupButton = () => {
    const firmwareHardware = this.props.apiFirmwareValue;
    const { wizardStepResults, device } = this.props;
    if (!device.body.setup_completed_at) {
      return <a className={"setup-button"}
        onClick={() => {
          this.props.dispatch(setPanelOpen(true));
          this.navigate(Path.setup());
        }}>
        {t("Setup")}
        {!isMobile() &&
          `: ${setupProgressString(wizardStepResults, { firmwareHardware })}`}
      </a>;
    }
  };

  JobsButton = () => {
    const isOpen = this.props.appState.popups.jobs;
    return <div className={"nav-popup-button-wrapper"}>
      <Popover position={Position.BOTTOM_RIGHT}
        portalClassName={"nav-popover-portal jobs-panel-portal"}
        popoverClassName={"jobs-panel"}
        isOpen={isOpen}
        enforceFocus={false}
        target={<button type="button"
          className={`jobs-button ${isOpen ? "hover" : ""}`}
          onClick={this.togglePopup("jobs")}
          aria-expanded={isOpen}>
          <LiveJobProgress />
        </button>}
        content={<JobsAndLogs
          dispatch={this.props.dispatch}
          bot={this.props.bot}
          getConfigValue={this.props.getConfigValue}
          logs={this.logs}
          sourceFbosConfig={this.props.sourceFbosConfig}
          fbosVersion={this.props.device.body.fbos_version}
          jobs={this.props.bot.hardware.jobs}
          device={this.props.device}
          timeSettings={this.props.timeSettings} />} />
    </div>;
  };

  CommandPaletteButton = () => {
    const mobile = isMobile();
    const label = mobile
      ? t("Commands")
      : `${t("Commands")} ${commandPaletteShortcut()}`;
    return <div className={[
      "nav-popup-button-wrapper",
      "command-palette-nav-button-wrapper",
    ].join(" ")}>
      <button type="button"
        className="command-palette-nav-button"
        title={label}
        aria-label={label}
        onClick={openCommandPalette}>
        <i className="fa fa-terminal" aria-hidden={true} />
        {!mobile && <span>{label}</span>}
      </button>
    </div>;
  };

  AppNavLinks = () =>
    <div className={"app-nav-links"}>
      <i className={"fa fa-bars mobile-menu-icon"}
        onClick={this.toggleMobileMenu} />
      <span className="mobile-menu-container">
        <MobileMenu
          designer={this.props.designer}
          dispatch={this.props.dispatch}
          close={this.closeMobileMenu}
          alertCount={this.props.alertCount}
          mobileMenuOpen={this.state.mobileMenuOpen}
          helpState={this.props.helpState} />
      </span>
      <span className="top-menu-container">
        <NavLinks
          designer={this.props.designer}
          dispatch={this.props.dispatch}
          close={this.closeMobileMenu}
          alertCount={this.props.alertCount}
          helpState={this.props.helpState} />
      </span>
    </div>;

  TickerList = () =>
    <ConnectedTickerList />;

  render() {
    /** Change document meta title on every route change. */
    updatePageInfo(Path.getSlug(Path.app()), Path.getSlug(Path.designer()));

    return <ErrorBoundary>
      <div className={[
        "nav-wrapper",
        "nav-load-in",
        this.isStaff ? "red" : "",
      ].join(" ")}>
        <a href="#main-content" className="skip-nav-link">
          {t("Skip to main content")}
        </a>
        <nav role="navigation">
          <div className="nav-bar grid no-gap">
            <this.TickerList />
            <div className="nav-group">
              <div className="nav-left">
                <this.AppNavLinks />
              </div>
              <div className="nav-right">
                <ErrorBoundary>
                  <this.ReadOnlyStatus />
                  <this.EstopButton />
                  <ConnectedConnectionStatus />
                  <this.SetupButton />
                  <this.TimeTravel />
                  <this.Coordinates />
                  <this.JobsButton />
                  <this.CommandPaletteButton />
                </ErrorBoundary>
              </div>
            </div>
          </div>
        </nav>
      </div>
    </ErrorBoundary>;
  }
}

export const NavBar =
  connect(mapStateToProps, undefined, undefined, navOptions)(
    RawNavBar);
