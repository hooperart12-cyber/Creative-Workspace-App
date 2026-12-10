/**
 * Project database schema (one SQLite file per project, see docs/DECISIONS.md ADR-004).
 *
 * Cloud-ready rules: UUID text primary keys, created_at/updated_at on every row,
 * soft delete via deleted_at. Never use auto-increment ids.
 * After editing this file run `npm run db:generate` to create a migration.
 */
import { sql } from 'drizzle-orm'
import {
  type AnySQLiteColumn,
  index,
  integer,
  real,
  sqliteTable,
  text,
  uniqueIndex
} from 'drizzle-orm/sqlite-core'

const timestamps = {
  createdAt: integer('created_at', { mode: 'timestamp_ms' })
    .notNull()
    .default(sql`(cast(unixepoch('subsec') * 1000 as integer))`),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
    .notNull()
    .default(sql`(cast(unixepoch('subsec') * 1000 as integer))`)
}

const softDelete = {
  deletedAt: integer('deleted_at', { mode: 'timestamp_ms' })
}

/** Single-row table describing the project itself. */
export const projectMeta = sqliteTable('project_meta', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  mainBoardId: text('main_board_id').notNull(),
  ...timestamps
})

/** Library folders (§8). Exist only in the database; moving assets never touches files. */
export const folders = sqliteTable(
  'folders',
  {
    id: text('id').primaryKey(),
    parentId: text('parent_id').references((): AnySQLiteColumn => folders.id),
    name: text('name').notNull(),
    sortOrder: real('sort_order').notNull().default(0),
    ...timestamps,
    ...softDelete
  },
  (t) => [index('folders_parent_idx').on(t.parentId)]
)

/** Imported files (§7, §8). Originals live at assets/<sha[0..2]>/<sha>.<ext> and are never modified. */
export const assets = sqliteTable(
  'assets',
  {
    id: text('id').primaryKey(),
    sha256: text('sha256').notNull(),
    originalName: text('original_name').notNull(),
    mime: text('mime').notNull(),
    ext: text('ext').notNull(),
    bytes: integer('bytes').notNull(),
    width: integer('width'),
    height: integer('height'),
    hasAlpha: integer('has_alpha', { mode: 'boolean' }),
    /** Set for PDFs once the file can be read. Null for other files and locked PDFs. */
    pageCount: integer('page_count'),
    /** Manually attached preview for formats the app cannot render (§7). Shared by every entry. */
    previewAssetId: text('preview_asset_id').references((): AnySQLiteColumn => assets.id),
    ...timestamps,
    ...softDelete
  },
  (t) => [uniqueIndex('assets_sha256_idx').on(t.sha256)]
)

/**
 * A named place for a stored original (ADR-016). Several entries can share one asset.
 * Trashing an entry does not hide board appearances of that asset.
 */
export const libraryEntries = sqliteTable(
  'library_entries',
  {
    id: text('id').primaryKey(),
    assetId: text('asset_id')
      .notNull()
      .references(() => assets.id),
    folderId: text('folder_id').references(() => folders.id),
    name: text('name').notNull(),
    ...timestamps,
    ...softDelete
  },
  (t) => [
    index('library_entries_folder_idx').on(t.folderId),
    index('library_entries_asset_idx').on(t.assetId),
    index('library_entries_deleted_idx').on(t.deletedAt),
    index('library_entries_name_idx').on(t.name)
  ]
)

/** Boards (§3). Nested via parent_board_id; the main board has no parent. */
export const boards = sqliteTable(
  'boards',
  {
    id: text('id').primaryKey(),
    parentBoardId: text('parent_board_id').references((): AnySQLiteColumn => boards.id),
    title: text('title').notNull(),
    coverAssetId: text('cover_asset_id').references(() => assets.id),
    /** Last viewport, restored when the board is reopened. */
    viewportX: real('viewport_x').notNull().default(0),
    viewportY: real('viewport_y').notNull().default(0),
    viewportZoom: real('viewport_zoom').notNull().default(1),
    /** Canvas tag pills: hidden, shown for the item under the pointer or selected, or always on. */
    tagVisibility: text('tag_visibility').notNull().default('hover'),
    /** How connections are drawn: full, adaptive, minimal, or hidden. */
    connectionDisplay: text('connection_display').notNull().default('adaptive'),
    /** Board default when a connection does not choose its own crossing style. */
    crossingStyle: text('crossing_style').notNull().default('plain'),
    /** Which comments are drawn: open, all, resolved, or hidden. */
    commentView: text('comment_view').notNull().default('open'),
    ...timestamps,
    ...softDelete
  },
  (t) => [index('boards_parent_idx').on(t.parentBoardId)]
)

/** Everything placed on a board canvas (§4, §5). Type-specific fields go in `data` (JSON). */
export const boardObjects = sqliteTable(
  'board_objects',
  {
    id: text('id').primaryKey(),
    boardId: text('board_id')
      .notNull()
      .references(() => boards.id),
    /** 'image' | 'text' | 'board' | 'document' | 'file' | … */
    type: text('type').notNull(),
    x: real('x').notNull().default(0),
    y: real('y').notNull().default(0),
    width: real('width').notNull().default(100),
    height: real('height').notNull().default(100),
    rotation: real('rotation').notNull().default(0),
    /** Fractional ordering so reordering touches one row. */
    zIndex: real('z_index').notNull().default(0),
    locked: integer('locked', { mode: 'boolean' }).notNull().default(false),
    groupId: text('group_id'),
    assetId: text('asset_id').references(() => assets.id),
    linkedBoardId: text('linked_board_id').references(() => boards.id),
    data: text('data', { mode: 'json' }).$type<Record<string, unknown>>().notNull().default({}),
    /**
     * Counts saves of the object's content (note text). A save names the revision it was based
     * on and is refused if another window saved in between, so edits never silently overwrite.
     */
    revision: integer('revision').notNull().default(0),
    ...timestamps,
    ...softDelete
  },
  (t) => [
    index('board_objects_board_idx').on(t.boardId),
    index('board_objects_asset_idx').on(t.assetId),
    index('board_objects_linked_board_idx').on(t.linkedBoardId)
  ]
)

/** One image inside a stack (§9). Crop and layout belong to this appearance, not the asset. */
export const stackSlides = sqliteTable(
  'stack_slides',
  {
    id: text('id').primaryKey(),
    stackId: text('stack_id')
      .notNull()
      .references(() => boardObjects.id, { onDelete: 'cascade' }),
    assetId: text('asset_id')
      .notNull()
      .references(() => assets.id),
    position: real('position').notNull().default(0),
    cropX: integer('crop_x'),
    cropY: integer('crop_y'),
    cropW: integer('crop_w'),
    cropH: integer('crop_h'),
    layoutX: real('layout_x'),
    layoutY: real('layout_y'),
    layoutWidth: real('layout_width'),
    layoutHeight: real('layout_height'),
    layoutRotation: real('layout_rotation'),
    layoutCropX: integer('layout_crop_x'),
    layoutCropY: integer('layout_crop_y'),
    layoutCropW: integer('layout_crop_w'),
    layoutCropH: integer('layout_crop_h'),
    sourceObjectId: text('source_object_id'),
    parentSlideId: text('parent_slide_id'),
    revisionNotes: text('revision_notes'),
    ...timestamps
  },
  (t) => [
    index('stack_slides_stack_idx').on(t.stackId, t.position),
    index('stack_slides_asset_idx').on(t.assetId)
  ]
)

/**
 * Tag library (§12). Partial unique indexes live in `0005_tags.sql` because Drizzle cannot
 * express them. `reusable = false` is a one-off owned by exactly one item.
 */
export const tags = sqliteTable('tags', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  normalizedName: text('normalized_name').notNull(),
  color: text('color'),
  reusable: integer('reusable', { mode: 'boolean' }).notNull().default(true),
  ownerType: text('owner_type'),
  ownerId: text('owner_id'),
  archivedAt: integer('archived_at', { mode: 'timestamp_ms' }),
  ...timestamps,
  ...softDelete
})

/** Replies on a comment card. The card itself is a board object of type `comment`. */
export const commentMessages = sqliteTable(
  'comment_messages',
  {
    id: text('id').primaryKey(),
    commentId: text('comment_id')
      .notNull()
      .references(() => boardObjects.id, { onDelete: 'cascade' }),
    body: text('body').notNull(),
    editedAt: integer('edited_at', { mode: 'timestamp_ms' }),
    ...timestamps,
    ...softDelete
  },
  (t) => [index('comment_messages_comment_idx').on(t.commentId, t.createdAt)]
)

/** Opt-in metadata for an external link card. Never fetched just because a project opened. */
export const linkPreviews = sqliteTable('link_previews', {
  objectId: text('object_id')
    .primaryKey()
    .references(() => boardObjects.id, { onDelete: 'cascade' }),
  url: text('url').notNull(),
  title: text('title'),
  description: text('description'),
  imageFile: text('image_file'),
  fetchedAt: integer('fetched_at', { mode: 'timestamp_ms' }).notNull(),
  error: text('error')
})

/** One reusable tag on an asset, library entry, canvas object, board, slide, or collection page. */
export const taggings = sqliteTable(
  'taggings',
  {
    id: text('id').primaryKey(),
    tagId: text('tag_id')
      .notNull()
      .references(() => tags.id),
    targetType: text('target_type').notNull(),
    targetId: text('target_id').notNull(),
    createdAt: timestamps.createdAt
  },
  (t) => [index('taggings_target_idx').on(t.targetType, t.targetId)]
)

/** Nested folders for collections. These are not library folders and not boards. */
export const collectionFolders = sqliteTable(
  'collection_folders',
  {
    id: text('id').primaryKey(),
    parentId: text('parent_id').references((): AnySQLiteColumn => collectionFolders.id),
    name: text('name').notNull(),
    sortOrder: real('sort_order').notNull().default(0),
    ...timestamps,
    ...softDelete
  },
  (t) => [index('collection_folders_parent_idx').on(t.parentId)]
)

/** Starting settings for a new collection. Later edits are not applied to existing collections. */
export const collectionTemplates = sqliteTable('collection_templates', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  builtin: integer('builtin', { mode: 'boolean' }).notNull().default(false),
  data: text('data', { mode: 'json' }).$type<Record<string, unknown>>().notNull().default({}),
  ...timestamps,
  ...softDelete
})

/** A page collection. Canvas cards point at this id; deleting a card does not delete the collection. */
export const collections = sqliteTable(
  'collections',
  {
    id: text('id').primaryKey(),
    folderId: text('folder_id').references(() => collectionFolders.id),
    templateId: text('template_id'),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    coverAssetId: text('cover_asset_id').references(() => assets.id),
    direction: text('direction').notNull().default('ltr'),
    firstPageSide: text('first_page_side').notNull().default('right'),
    numberStart: integer('number_start').notNull().default(1),
    plannerView: text('planner_view').notNull().default('grid'),
    gridDensity: text('grid_density').notNull().default('balanced'),
    gridSize: real('grid_size').notNull().default(160),
    spreadZoom: real('spread_zoom').notNull().default(1),
    overallStatus: text('overall_status').notNull().default('not_started'),
    sortOrder: real('sort_order').notNull().default(0),
    revision: integer('revision').notNull().default(0),
    nextCollectionId: text('next_collection_id'),
    readerPageId: text('reader_page_id'),
    readerLayout: text('reader_layout').notNull().default('single'),
    readerZoom: real('reader_zoom').notNull().default(1),
    readerX: real('reader_x').notNull().default(0),
    readerY: real('reader_y').notNull().default(0),
    readerInteractedAt: integer('reader_interacted_at', { mode: 'timestamp_ms' }),
    plannerPageId: text('planner_page_id'),
    plannerAnchor: real('planner_anchor').notNull().default(0),
    ...timestamps,
    ...softDelete
  },
  (t) => [index('collections_folder_idx').on(t.folderId)]
)

/** Named production stages for one collection. Removing a stage keeps the row for its notes. */
export const collectionStages = sqliteTable(
  'collection_stages',
  {
    id: text('id').primaryKey(),
    collectionId: text('collection_id')
      .notNull()
      .references(() => collections.id),
    name: text('name').notNull(),
    position: real('position').notNull().default(0),
    removedAt: integer('removed_at', { mode: 'timestamp_ms' }),
    ...timestamps
  },
  (t) => [index('collection_stages_collection_idx').on(t.collectionId, t.position)]
)

/** One page identity. Its number is derived from position and role, never stored as its id. */
export const collectionPages = sqliteTable(
  'collection_pages',
  {
    id: text('id').primaryKey(),
    collectionId: text('collection_id')
      .notNull()
      .references(() => collections.id),
    position: real('position').notNull().default(0),
    title: text('title').notNull().default(''),
    label: text('label').notNull().default(''),
    unnumbered: integer('unnumbered', { mode: 'boolean' }),
    role: text('role'),
    notes: text('notes').notNull().default(''),
    overallStatus: text('overall_status').notNull().default('not_started'),
    displayedVersionId: text('displayed_version_id'),
    span: integer('span').notNull().default(1),
    spreadId: text('spread_id'),
    revision: integer('revision').notNull().default(0),
    ...timestamps,
    ...softDelete
  },
  (t) => [index('collection_pages_collection_idx').on(t.collectionId, t.position)]
)

/** One named artwork choice for a page. The asset file is not modified. */
export const pageVersions = sqliteTable(
  'page_versions',
  {
    id: text('id').primaryKey(),
    pageId: text('page_id')
      .notNull()
      .references(() => collectionPages.id),
    name: text('name').notNull().default(''),
    assetId: text('asset_id')
      .notNull()
      .references(() => assets.id),
    position: real('position').notNull().default(0),
    cropX: integer('crop_x'),
    cropY: integer('crop_y'),
    cropW: integer('crop_w'),
    cropH: integer('crop_h'),
    sourceSlideId: text('source_slide_id'),
    parentVersionId: text('parent_version_id'),
    revisionNotes: text('revision_notes'),
    ...timestamps
  },
  (t) => [index('page_versions_page_idx').on(t.pageId, t.position)]
)

/** Progress for one page on one stage. A stage from another collection can remain after a move. */
export const pageStageStates = sqliteTable(
  'page_stage_states',
  {
    pageId: text('page_id')
      .notNull()
      .references(() => collectionPages.id),
    stageId: text('stage_id')
      .notNull()
      .references(() => collectionStages.id),
    state: text('state').notNull().default('not_started'),
    note: text('note').notNull().default('')
  },
  (t) => [index('page_stage_states_page_idx').on(t.pageId)]
)

/** A flat contents entry or a simple page bookmark. Neither stores a camera. */
export const collectionNav = sqliteTable(
  'collection_nav',
  {
    id: text('id').primaryKey(),
    collectionId: text('collection_id')
      .notNull()
      .references(() => collections.id),
    pageId: text('page_id')
      .notNull()
      .references(() => collectionPages.id),
    kind: text('kind').notNull(),
    title: text('title').notNull().default(''),
    position: real('position').notNull().default(0),
    ...timestamps,
    ...softDelete
  },
  (t) => [index('collection_nav_collection_idx').on(t.collectionId, t.position)]
)

/** An outgoing link on a page. Identity is the destination id, not its title. */
export const pageLinks = sqliteTable(
  'page_links',
  {
    id: text('id').primaryKey(),
    pageId: text('page_id')
      .notNull()
      .references(() => collectionPages.id),
    destination: text('destination', { mode: 'json' })
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    ...timestamps,
    ...softDelete
  },
  (t) => [index('page_links_page_idx').on(t.pageId)]
)

/** A threaded comment on a page. It is not a canvas connection. */
export const pageComments = sqliteTable(
  'page_comments',
  {
    id: text('id').primaryKey(),
    pageId: text('page_id')
      .notNull()
      .references(() => collectionPages.id),
    status: text('status').notNull().default('open'),
    revision: integer('revision').notNull().default(0),
    ...timestamps,
    ...softDelete
  },
  (t) => [index('page_comments_page_idx').on(t.pageId)]
)

export const pageCommentMessages = sqliteTable(
  'page_comment_messages',
  {
    id: text('id').primaryKey(),
    commentId: text('comment_id')
      .notNull()
      .references(() => pageComments.id, { onDelete: 'cascade' }),
    body: text('body').notNull(),
    ...timestamps,
    ...softDelete
  },
  (t) => [index('page_comment_messages_comment_idx').on(t.commentId, t.createdAt)]
)

/**
 * The one project master contents list (M10). `singleton` is always 1, so a second row cannot exist.
 * Canvas cards point at this id. They are not extra tables of contents.
 */
export const masterToc = sqliteTable(
  'master_toc',
  {
    id: text('id').primaryKey(),
    singleton: integer('singleton').notNull().default(1),
    title: text('title').notNull().default('Master Contents'),
    revision: integer('revision').notNull().default(0),
    ...timestamps
  },
  (t) => [uniqueIndex('master_toc_singleton_idx').on(t.singleton)]
)

/** A heading or a manually added link in the master contents. Order is among siblings. */
export const tocNodes = sqliteTable(
  'toc_nodes',
  {
    id: text('id').primaryKey(),
    tocId: text('toc_id')
      .notNull()
      .references(() => masterToc.id),
    parentId: text('parent_id'),
    nodeType: text('node_type').notNull(),
    destination: text('destination', { mode: 'json' }).$type<Record<string, unknown> | null>(),
    labelMode: text('label_mode').notNull().default('custom'),
    customLabel: text('custom_label'),
    lastKnownLabel: text('last_known_label'),
    orderKey: real('order_key').notNull().default(0),
    revision: integer('revision').notNull().default(0),
    ...timestamps,
    ...softDelete
  },
  (t) => [index('toc_nodes_parent_idx').on(t.tocId, t.parentId, t.orderKey)]
)

/** A named place on a board. Links store this id, not a copy of the coordinates. */
export const navAnchors = sqliteTable(
  'nav_anchors',
  {
    id: text('id').primaryKey(),
    boardId: text('board_id')
      .notNull()
      .references(() => boards.id),
    name: text('name').notNull(),
    mode: text('mode').notNull(),
    x: real('x'),
    y: real('y'),
    width: real('width'),
    height: real('height'),
    objectId: text('object_id'),
    localX: real('local_x'),
    localY: real('local_y'),
    localW: real('local_w'),
    localH: real('local_h'),
    cameraMode: text('camera_mode').notNull().default('keep_zoom'),
    savedZoom: real('saved_zoom'),
    revision: integer('revision').notNull().default(0),
    ...timestamps,
    ...softDelete
  },
  (t) => [index('nav_anchors_board_idx').on(t.boardId)]
)

/** A named group inside the one project Pins list. */
export const pinGroups = sqliteTable(
  'pin_groups',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    orderKey: real('order_key').notNull().default(0),
    revision: integer('revision').notNull().default(0),
    ...timestamps,
    ...softDelete
  },
  (t) => [index('pin_groups_order_idx').on(t.orderKey)]
)

/** A shortcut. Unpinning deletes this row's live state only, never the destination. */
export const navPins = sqliteTable(
  'nav_pins',
  {
    id: text('id').primaryKey(),
    groupId: text('group_id'),
    destination: text('destination', { mode: 'json' }).$type<Record<string, unknown>>().notNull(),
    labelMode: text('label_mode').notNull().default('inherited'),
    customLabel: text('custom_label'),
    lastKnownLabel: text('last_known_label'),
    orderKey: real('order_key').notNull().default(0),
    revision: integer('revision').notNull().default(0),
    ...timestamps,
    ...softDelete
  },
  (t) => [index('nav_pins_group_idx').on(t.groupId, t.orderKey)]
)

/** A named group of marks on one image appearance, stack slide, or page version. */
export const annotationLayers = sqliteTable(
  'annotation_layers',
  {
    id: text('id').primaryKey(),
    ownerKind: text('owner_kind').notNull(),
    ownerId: text('owner_id').notNull(),
    name: text('name').notNull(),
    position: real('position').notNull().default(0),
    revision: integer('revision').notNull().default(0),
    ...timestamps,
    ...softDelete
  },
  (t) => [index('annotation_layers_owner_idx').on(t.ownerKind, t.ownerId, t.position)]
)

/** A mark on one owner. Geometry is normalized to the full source image. */
export const annotations = sqliteTable(
  'annotations',
  {
    id: text('id').primaryKey(),
    ownerKind: text('owner_kind').notNull(),
    ownerId: text('owner_id').notNull(),
    layerId: text('layer_id')
      .notNull()
      .references(() => annotationLayers.id),
    type: text('type').notNull(),
    geometry: text('geometry', { mode: 'json' }).$type<Record<string, unknown>>().notNull(),
    style: text('style', { mode: 'json' }).$type<Record<string, unknown>>().notNull(),
    text: text('text').notNull().default(''),
    status: text('status').notNull().default('open'),
    label: text('label').notNull().default(''),
    revision: integer('revision').notNull().default(0),
    ...timestamps,
    ...softDelete
  },
  (t) => [index('annotations_owner_idx').on(t.ownerKind, t.ownerId, t.deletedAt)]
)

/** A link from a mark to an existing M8 or M9 thread. The thread stays the reply store. */
export const annotationThreadLinks = sqliteTable(
  'annotation_thread_links',
  {
    id: text('id').primaryKey(),
    annotationId: text('annotation_id')
      .notNull()
      .references(() => annotations.id),
    threadKind: text('thread_kind').notNull(),
    threadId: text('thread_id').notNull(),
    createdAt: timestamps.createdAt
  },
  (t) => [uniqueIndex('annotation_thread_unique').on(t.annotationId, t.threadKind, t.threadId)]
)
