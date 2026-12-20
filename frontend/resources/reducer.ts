import { generateReducer } from "../redux/generate_reducer";
import { joinKindAndId } from "./join_kind_and_id";
import { arrayWrap } from "./util";
import { GridItem, RestResources } from "./interfaces";
import {
  applyResourceUpdate,
  indexUpsert,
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

const batchWriteKind = (payload: TaggedResource | TaggedResource[]) => {
  const resources = arrayWrap(payload);
  const kind = resources[0]?.kind;
  return ["Log", "Point", "SensorReading"].includes(kind)
    && resources.every(r => r.kind == kind)
    ? kind
    : undefined;
};

// These writes update the common indexes without mutating unrelated bodies.
const indexedWriteKind = (state: RestResources, action: ReduxAction<unknown>) => {
  if ([Actions.BATCH_DESTROY_RESOURCE_OK, Actions.BATCH_INIT, Actions.INIT_RESOURCE]
    .includes(action.type)) {
    return batchWriteKind(action.payload as TaggedResource | TaggedResource[]);
  }
  switch (action.type) {
    case Actions.SAVE_POINTS_OK:
    case Actions.DELETE_POINT_OK:
      return "Point";
    case Actions.SAVE_RESOURCE_OK: {
      const { kind } = action.payload as TaggedResource;
      return ["Device", "Log", "Point", "WebAppConfig"].includes(kind)
        ? kind
        : undefined;
    }
    case Actions.OVERWRITE_RESOURCE: {
      const { uuid } = action.payload as EditResourceParams;
      const kind = state.index.references[uuid]?.kind;
      return kind == "Sequence" ? kind : undefined;
    }
    case Actions.EDIT_RESOURCE: {
      const { uuid } = action.payload as EditResourceParams;
      const kind = state.index.references[uuid]?.kind;
      return kind && ["Device", "Point", "WebAppConfig"].includes(kind)
        ? kind
        : undefined;
    }
  }
};

const cloneByKind = (index: RestResources["index"], kind: TaggedResource["kind"]) =>
  ({ ...index.byKind, [kind]: { ...index.byKind[kind] } });

const cloneIndexedWrite = (state: RestResources, action: ReduxAction<unknown>,
  kind: TaggedResource["kind"]) => {
  const { index } = state;
  const references = { ...index.references };
  if (kind == "Sequence") {
    // Sanitizing an edit also tags nodes in the other sequences.
    Object.keys(index.byKind.Sequence).forEach(uuid => {
      references[uuid] = defensiveClone(index.references[uuid]);
    });
  } else if (action.type == Actions.EDIT_RESOURCE) {
    const { uuid } = action.payload as EditResourceParams;
    references[uuid] = defensiveClone(findByUuid(index, uuid));
  }
  return {
    ...state,
    index: {
      ...index,
      references,
      ...(kind == "Sequence" && {
        sequenceMetas: { ...index.sequenceMetas },
        sequenceFolders: defensiveClone(index.sequenceFolders),
      }),
      all: { ...index.all },
      byKind: cloneByKind(index, kind),
      byKindAndId: { ...index.byKindAndId },
      inUse: { ...index.inUse },
    },
  };
};

const cloneResources = (state: RestResources, action: ReduxAction<unknown>) => {
  if (action.type == Actions.DELETE_POINT_START
    || action.type == Actions.GRID_SAVE_START) {
    return { ...state, index: { ...state.index } };
  }
  const { index } = state;
  if (action.type == Actions.RESOURCE_READY) {
    const { body, kind } = action.payload as SyncBodyContents<TaggedResource>;
    // Folder and boot-sequence hooks update nested indexes in place.
    if (["Folder", "FbosConfig"].includes(kind) && body.length) {
      return defensiveClone(state);
    }
    const next = { ...state, loaded: [...state.loaded] };
    if (!body.length) { return next; }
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
    .add<TaggedPoint[]>(Actions.SAVE_POINTS_OK, (s, { payload }) => {
      indexUpsert(s.index, payload, "ongoing");
      return s;
    })
    .add<TaggedResource>(Actions.SAVE_RESOURCE_OK, (s, { payload }) => {
      indexUpsert(s.index, [
        { ...payload, specialStatus: SpecialStatus.SAVED },
      ], "ongoing");
      return s;
    })
    .add<EditResourceParams>(Actions.EDIT_RESOURCE, (s, { payload }) => {
      const { update } = payload;
      const target = findByUuid(s.index, payload.uuid);
      const before = defensiveClone(target.body);
      applyResourceUpdate(target, update);
      const didChange = !equals(before, target.body);
      if (didChange) {
        mutateSpecialStatus(target.uuid, s.index, SpecialStatus.DIRTY);
        indexUpsert(s.index, [target], "ongoing");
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
      indexUpsert(s.index, [original], "ongoing");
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
      payload.map(p => {
        indexRemove(s.index, p);
        folderIndexer(p, s.index);
      });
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
    .add<{ gridId: string, saved: GridItem[] }>(
      Actions.GRID_SAVE_COMPLETE, (s, { payload }) => {
        delete s.index.savingGrids?.[payload.gridId];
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
