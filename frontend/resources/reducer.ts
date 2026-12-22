import { generateReducer } from "../redux/generate_reducer";
import { joinKindAndId } from "./join_kind_and_id";
import { GridItem, RestResources } from "./interfaces";
import {
  applyResourceUpdate,
  indexUpsert,
  indexUpdate,
  mutateSpecialStatus,
  findByUuid,
  indexRemove,
  finishPointDeletion,
  PointDeletion,
  initResourceReducer,
  afterEach,
  beforeEach,
  folderIndexer,
  reindexFolders,
} from "./reducer_support";
import { TaggedPoint, TaggedResource, SpecialStatus } from "farmbot";
import { Actions } from "../constants";
import { EditResourceParams } from "../api/interfaces";
import { defensiveClone, equals } from "../util/util";
import { merge } from "lodash";
import { SyncBodyContents } from "../sync/actions";
import type { GeneralizedError } from "./actions";
import { initialState as helpState } from "../help/reducer";
import { initialState as designerState } from "../farm_designer/reducer";
import { farmwareState } from "../farmware/reducer";
import { initialState as regimenState } from "../regimens/reducer";
import { initialState as sequenceState } from "../sequences/reducer";
import { initialState as alertState } from "../messages/reducer";
import { ingest } from "../folders/data_transfer";
import {
  isSearchMatchFolder,
  searchFolderTree, sequenceSearchMatch,
} from "../folders/search_folder_tree";
import { photosState } from "../photos/reducer";
import { SequenceResource } from "farmbot/dist/resources/api_resources";
import { FolderUnion } from "../folders/interfaces";
import type { ReduxAction } from "../redux/interfaces";

export const emptyState = (): RestResources => {
  return {
    consumers: {
      sequences: defensiveClone(sequenceState),
      regimens: defensiveClone(regimenState),
      farm_designer: defensiveClone(designerState),
      photos: defensiveClone(photosState),
      farmware: defensiveClone(farmwareState),
      help: defensiveClone(helpState),
      alerts: defensiveClone(alertState)
    },
    loaded: [],
    index: {
      all: {},
      byKind: {
        Alert: {},
        Crop: {},
        Curve: {},
        Device: {},
        FarmEvent: {},
        FarmwareEnv: {},
        FarmwareInstallation: {},
        FbosConfig: {},
        FirmwareConfig: {},
        Folder: {},
        Image: {},
        Log: {},
        Peripheral: {},
        PinBinding: {},
        Plant: {},
        PlantTemplate: {},
        Point: {},
        PointGroup: {},
        Regimen: {},
        SavedGarden: {},
        Sensor: {},
        SensorReading: {},
        Sequence: {},
        SceneObject: {},
        Tool: {},
        User: {},
        WebAppConfig: {},
        WebcamFeed: {},
        WizardStepResult: {},
        Telemetry: {},
      },
      byKindAndId: {},
      references: {},
      sequenceMetas: {},
      inUse: {
        "Regimen.FarmEvent": {},
        "Sequence.FarmEvent": {},
        "Sequence.Regimen": {},
        "Sequence.Sequence": {},
        "Sequence.PinBinding": {},
        "Sequence.FbosConfig": {},
        "Curve.Point": {},
      },
      sequenceFolders: {
        localMetaAttributes: {},
        folders: {
          folders: [],
          noFolder: [],
        },
      }
    }
  };
};

// A homogeneous batch can share all other resource buckets.
const indexedWriteKind = (state: RestResources, action: ReduxAction<unknown>) => {
  switch (action.type) {
    case Actions.SAVE_POINTS_RESULT:
    case Actions.DELETE_POINT_OK:
      return "Point";
    case Actions.GRID_PREVIEW:
      return gridWriteKind(state, action.payload as GridPreview);
    case Actions.BATCH_INIT:
    case Actions.BATCH_DESTROY_RESOURCE_OK: {
      const resources = action.payload as TaggedResource[];
      const kind = resources[0]?.kind;
      return resources.every(r => r.kind == kind) ? kind : undefined;
    }
    case Actions.INIT_RESOURCE:
    case Actions.DESTROY_RESOURCE_OK:
    case Actions.SAVE_RESOURCE_OK:
      return (action.payload as TaggedResource).kind;
    case Actions.OVERWRITE_RESOURCE:
    case Actions.EDIT_RESOURCE: {
      const { uuid } = action.payload as EditResourceParams;
      return state.index.references[uuid]?.kind;
    }
  }
};

const cloneByKind = (index: RestResources["index"], kind: TaggedResource["kind"]) =>
  ({ ...index.byKind, [kind]: { ...index.byKind[kind] } });

const cloneIndexedWrite = (state: RestResources, action: ReduxAction<unknown>,
  kind: TaggedResource["kind"]) => {
  const { index } = state;
  if (!Object.prototype.hasOwnProperty.call(index.byKind, kind)) {
    return defensiveClone(state);
  }
  const update = action.type == Actions.EDIT_RESOURCE
    || action.type == Actions.OVERWRITE_RESOURCE
    || action.type == Actions.SAVE_RESOURCE_OK;
  const references = { ...index.references };
  if (kind == "Sequence") {
    // Sanitizing an edit also tags nodes in the other sequences.
    Object.keys(index.byKind.Sequence).forEach(uuid => {
      references[uuid] = defensiveClone(index.references[uuid]);
    });
  } else if (action.type == Actions.EDIT_RESOURCE ||
    action.type == Actions.OVERWRITE_RESOURCE) {
    const { uuid } = action.payload as EditResourceParams;
    references[uuid] = defensiveClone(findByUuid(index, uuid));
  }
  return {
    ...state,
    index: {
      ...index,
      references,
      ...(kind == "Sequence" && { sequenceMetas: { ...index.sequenceMetas } }),
      ...((kind == "Sequence" || kind == "Folder") && {
        sequenceFolders: defensiveClone(index.sequenceFolders),
      }),
      ...(!update && {
        all: { ...index.all },
        byKindAndId: { ...index.byKindAndId },
      }),
      byKind: cloneByKind(index, kind),
      inUse: { ...index.inUse },
    },
  };
};

interface GridPreview {
  previous: string[];
  next: GridItem[];
}

const gridWriteKind = (state: RestResources, { previous, next }: GridPreview) => {
  const kind = next[0]?.kind;
  const singleKind = next.every(r => r.kind == kind) &&
    previous.every(id => (state.index.references[id]?.kind ?? kind) == kind);
  return singleKind ? kind : undefined;
};

interface GridSaveResult {
  gridId: string;
  saved: GridItem[];
}

const cloneResources = (state: RestResources, action: ReduxAction<unknown>) => {
  if (action.type == Actions.DELETE_POINT_START
    || action.type == Actions.GRID_SAVE_START) {
    return { ...state, index: { ...state.index } };
  }
  const { index } = state;
  if (action.type == Actions.GRID_SAVE_COMPLETE) {
    const { saved } = action.payload as GridSaveResult;
    // One grid contains either points or saved garden templates.
    return saved.length
      ? cloneIndexedWrite(state, action, saved[0].kind)
      : { ...state, index: { ...index } };
  }
  if (action.type == Actions.RESOURCE_READY) {
    const { body, kind } = action.payload as SyncBodyContents<TaggedResource>;
    const next = { ...state, loaded: [...state.loaded] };
    if (!body.length) { return next; }
    if (body.some(r => r.kind != kind)) { return defensiveClone(state); }
    return cloneIndexedWrite(next, action, kind);
  }
  if (action.type == Actions.FOLDER_SEARCH
    || action.type == Actions.FOLDER_TOGGLE
    || action.type == Actions.FOLDER_TOGGLE_ALL
    || action.type == Actions.FOLDER_TOGGLE_EDIT) {
    return {
      ...state,
      index: { ...index, sequenceFolders: defensiveClone(index.sequenceFolders) },
    };
  }
  const kind = indexedWriteKind(state, action);
  if (kind) { return cloneIndexedWrite(state, action, kind); }
  if (action.type != Actions.SAVE_RESOURCE_START) {
    return defensiveClone(state);
  }
  // A status change also invalidates selectors for this resource kind.
  const { uuid } = action.payload as TaggedResource;
  const resource = findByUuid(index, uuid);
  const byKind = cloneByKind(index, resource.kind);
  const references = {
    ...index.references,
    [uuid]: defensiveClone(resource),
  };
  return { ...state, index: { ...index, references, byKind } };
};

/** Responsible for all RESTful resources. */
export const resourceReducer =
  generateReducer<RestResources>(emptyState(), cloneResources)
    .beforeEach(beforeEach)
    .afterEach(afterEach)
    .add<TaggedPoint[]>(Actions.SAVE_POINTS_RESULT, (s, { payload }) => {
      indexUpsert(s.index, payload, "ongoing");
      return s;
    })
    .add<TaggedResource>(Actions.SAVE_RESOURCE_OK, (s, { payload }) => {
      // Tagging saved sequence nodes must leave the submitted snapshot intact.
      const saved = payload.kind == "Sequence" ? defensiveClone(payload) : payload;
      indexUpdate(s.index, { ...saved, specialStatus: SpecialStatus.SAVED });
      return s;
    })
    .add<EditResourceParams>(Actions.EDIT_RESOURCE, (s, { payload }) => {
      const { update } = payload;
      const target = findByUuid(s.index, payload.uuid);
      const before = defensiveClone(target.body);
      applyResourceUpdate(target, update);
      const didChange = !equals(before, target.body);
      if (didChange) {
        target.specialStatus = payload.specialStatus ?? SpecialStatus.DIRTY;
        indexUpdate(s.index, target);
      }
      return s;
    })
    .add<EditResourceParams>(Actions.OVERWRITE_RESOURCE, (s, { payload }) => {
      const { uuid, specialStatus } = payload;
      const original = findByUuid(s.index, uuid);
      const update = original.kind == "Sequence"
        ? defensiveClone(payload.update)
        : payload.update;
      if (original.kind == "Sequence" && original.body.sequence_version_id
        && specialStatus != SpecialStatus.SAVED) {
        (update as SequenceResource).forked = true;
      }
      original.body = update;
      indexUpdate(s.index, original);
      mutateSpecialStatus(uuid, s.index, specialStatus);
      return s;
    })
    .add<SyncBodyContents<TaggedResource>>(
      Actions.RESOURCE_READY, (s, { payload }) => {
        !s.loaded.includes(payload.kind) && s.loaded.push(payload.kind);
        indexUpsert(s.index, payload.body, "initial");
        return s;
      })
    .add<TaggedResource>(Actions.REFRESH_RESOURCE_OK, (s, { payload }) => {
      indexUpsert(s.index, [payload], "ongoing");
      mutateSpecialStatus(payload.uuid, s.index);
      return s;
    })
    .add<string[]>(Actions.DELETE_POINT_START, (s, { payload }) => {
      const hidden = { ...s.index.deletingPoints };
      payload.forEach(uuid => hidden[uuid] = true);
      s.index.deletingPoints = hidden;
      return s;
    })
    .add<PointDeletion>(Actions.DELETE_POINT_OK, (s, { payload }) => {
      finishPointDeletion(s.index, payload);
      return s;
    })
    .add<TaggedResource>(Actions.DESTROY_RESOURCE_OK, (s, { payload }) => {
      indexRemove(s.index, payload);
      folderIndexer(payload, s.index);
      return s;
    })
    .add<TaggedResource[]>(Actions.BATCH_DESTROY_RESOURCE_OK, (s, { payload }) => {
      indexRemove(s.index, payload);
      payload.forEach(p => folderIndexer(p, s.index));
      return s;
    })
    .add<GeneralizedError>(Actions._RESOURCE_NO, (s, { payload }) => {
      merge(findByUuid(s.index, payload.uuid), payload);
      mutateSpecialStatus(payload.uuid, s.index, payload.statusBeforeError);
      return s;
    })
    .add<TaggedResource>(Actions.INIT_RESOURCE, initResourceReducer)
    .add<string>(Actions.REFRESH_RESOURCE_START, (s, a) => {
      mutateSpecialStatus(a.payload, s.index, SpecialStatus.SAVING);
      return s;
    })
    .add<GeneralizedError>(Actions.REFRESH_RESOURCE_NO, (s, { payload }) => {
      mutateSpecialStatus(payload.uuid, s.index);
      return s;
    })
    .add<TaggedResource>(Actions.SAVE_RESOURCE_START, (s, { payload }) => {
      mutateSpecialStatus(payload.uuid, s.index, SpecialStatus.SAVING);
      return s;
    })
    .add<{ gridId: string, items: GridItem[] }>(
      Actions.GRID_SAVE_START, (s, { payload }) => {
        s.index.savingGrids = {
          ...s.index.savingGrids, [payload.gridId]: payload.items,
        };
        return s;
      })
    .add<GridPreview>(Actions.GRID_PREVIEW, (s, { payload }) => {
      const previous = payload.previous.map(uuid => s.index.references[uuid])
        .filter((r): r is TaggedResource =>
          r?.specialStatus == SpecialStatus.DIRTY && !r.body.id);
      indexRemove(s.index, previous, payload.next);
      return s;
    })
    .add<GridSaveResult>(Actions.GRID_SAVE_COMPLETE, (s, { payload }) => {
      if (s.index.savingGrids) {
        s.index.savingGrids = { ...s.index.savingGrids };
        delete s.index.savingGrids[payload.gridId];
      }
      const additions = payload.saved.filter(item =>
        !s.index.byKindAndId[joinKindAndId(item.kind, item.body.id)]);
      indexUpsert(s.index, additions, "ongoing");
      return s;
    })
    .add<TaggedResource[]>(Actions.BATCH_INIT, (s, { payload }) => {
      // Rebuild point groups and curve usage once for the whole grid.
      if (payload.every(resource => resource.kind === "Point")) {
        indexUpsert(s.index, payload, "ongoing");
      } else {
        payload.forEach(resource => indexUpsert(s.index, [resource], "ongoing"));
      }
      return s;
    })
    .add<{ id: number }>(Actions.FOLDER_TOGGLE, (s, { payload }) => {
      const { localMetaAttributes } = s.index.sequenceFolders;
      const record = localMetaAttributes[parseInt("" + payload.id)];
      record.open = !record.open;
      reindexFolders(s.index);
      return s;
    })
    .add<boolean>(Actions.FOLDER_TOGGLE_ALL, (s, { payload }) => {
      const { localMetaAttributes } = s.index.sequenceFolders;
      Object.keys(localMetaAttributes).map((x) => {
        localMetaAttributes[parseInt("" + x)].open = payload;
      });
      reindexFolders(s.index);
      return s;
    })
    .add<{ id: number }>(Actions.FOLDER_TOGGLE_EDIT, (s, { payload }) => {
      const { localMetaAttributes } = s.index.sequenceFolders;
      const record = localMetaAttributes[parseInt("" + payload.id)];
      record.editing = !record.editing;

      reindexFolders(s.index);

      return s;
    })
    .add<string | undefined>(Actions.FOLDER_SEARCH, (s, { payload }) => {
      s.index.sequenceFolders.searchTerm = payload;
      if (payload) {
        const folders = searchFolderTree({
          references: s.index.references,
          searchTerm: payload,
          root: s.index.sequenceFolders.folders
        });
        const { localMetaAttributes } = s.index.sequenceFolders;
        const folderIds = Object.keys(localMetaAttributes) as unknown as number[];
        /** Stash folder expansion state upon search start. */
        if (!s.index.sequenceFolders.stashedOpenState) {
          const stashedOpenState: Record<number, boolean> = {};
          folderIds.map(id => {
            stashedOpenState[id] =
              !!s.index.sequenceFolders.localMetaAttributes[id].open;
          });
          s.index.sequenceFolders.stashedOpenState = stashedOpenState;
        }
        /** Expand all folders when searching. */
        folderIds.map(id => {
          s.index.sequenceFolders.localMetaAttributes[id].open = true;
        });
        const nextFolder = ingest({
          localMetaAttributes,
          folders
        });
        const match = (folders?: FolderUnion[]) =>
          (folders && isSearchMatchFolder(payload, folders))
            ? () => true
            : sequenceSearchMatch(payload, s.index);
        nextFolder.noFolder = nextFolder.noFolder.filter(match());
        /** `ingest` overwrites `content` set by `searchFolderTree`.
         *  Filter sequences here instead. */
        nextFolder.folders.map(lvl1 => {
          lvl1.content = lvl1.content.filter(match([lvl1]));
          lvl1.children.map(lvl2 => {
            lvl2.content = lvl2.content.filter(match([lvl1, lvl2]));
            lvl2.children.map(lvl3 => {
              lvl3.content = lvl3.content.filter(match([lvl1, lvl2, lvl3]));
            });
          });
        });
        s.index.sequenceFolders.filteredFolders = nextFolder;
      } else {
        s.index.sequenceFolders.filteredFolders = undefined;
        /** Restore pre-search folder open state. */
        const stashed = Object.entries(
          s.index.sequenceFolders.stashedOpenState || {},
        ) as unknown as [number, boolean][];
        stashed.map(([id, open]) => {
          s.index.sequenceFolders.localMetaAttributes[id].open = open;
        });
        s.index.sequenceFolders.stashedOpenState = undefined;
      }
      reindexFolders(s.index);
      return s;
    });
