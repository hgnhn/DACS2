---
name: JobRadius
description: Readable local recruitment tasks on light neutral surfaces with teal actions.
colors:
  accent: "#087e79"
  accent-hover: "#066762"
  ink: "#193b3a"
  muted: "#586d6c"
  line: "#dce5e4"
  subtle: "#edf3f2"
  page: "#f6f8f8"
  surface: "white"
  focus: "#0c928b"
  control-border: "#7d9592"
  control-border-hover: "#657f7b"
  placeholder: "#667876"
  secondary-border: "#b9cbc8"
  secondary-border-hover: "#8aa9a5"
  field-label: "#354e4c"
  danger: "#b33d38"
  danger-hover: "#962e2a"
  field-error: "#a53833"
  danger-outline-border: "#d9a4a1"
  danger-outline-text: "#9c332e"
  selected-row: "#ecf6f4"
  selected-row-outline: "#93c6bf"
  active-nav: "#e4f0ed"
  active-nav-text: "#08665e"
  badge-bg: "#f0f4f3"
  badge-border: "#d6e1df"
  badge-text: "#4c615f"
  info-bg: "#edf4f3"
  info-border: "#c5dbd8"
  info-text: "#2e5652"
  error-bg: "#fff3f2"
  error-border: "#efd0cd"
  error-text: "#91332e"
  success-bg: "#eaf6ef"
  success-border: "#c4dfcf"
  success-text: "#285e3d"
  selected-pin: "#d26935"
  search-point: "#187fc1"
typography:
  headline:
    fontFamily: "'Segoe UI', -apple-system, BlinkMacSystemFont, Arial, sans-serif"
    fontSize: "2rem"
    fontWeight: 700
    lineHeight: 1.3
    letterSpacing: "-0.025em"
  title:
    fontFamily: "'Segoe UI', -apple-system, BlinkMacSystemFont, Arial, sans-serif"
    fontSize: "1.2rem"
    fontWeight: 650
    lineHeight: 1.4
    letterSpacing: "-0.012em"
  subheading:
    fontFamily: "'Segoe UI', -apple-system, BlinkMacSystemFont, Arial, sans-serif"
    fontSize: "1rem"
    fontWeight: 650
    lineHeight: 1.55
  body:
    fontFamily: "'Segoe UI', -apple-system, BlinkMacSystemFont, Arial, sans-serif"
    fontSize: "15px"
    lineHeight: 1.55
  label:
    fontFamily: "'Segoe UI', -apple-system, BlinkMacSystemFont, Arial, sans-serif"
    fontSize: "0.85rem"
    fontWeight: 600
  button:
    fontFamily: "'Segoe UI', -apple-system, BlinkMacSystemFont, Arial, sans-serif"
    fontSize: "0.92rem"
    fontWeight: 600
    lineHeight: 1.4
  badge:
    fontFamily: "'Segoe UI', -apple-system, BlinkMacSystemFont, Arial, sans-serif"
    fontSize: "0.76rem"
    fontWeight: 600
    lineHeight: 1.55
rounded:
  badge: "5px"
  toggle: "6px"
  control: "7px"
  notice: "8px"
  dropdown: "9px"
  list-end: "10px"
  surface: "12px"
  modal: "14px"
  circle: "50%"
spacing:
  space-4: "4px"
  space-6: "6px"
  space-8: "8px"
  space-10: "10px"
  space-12: "12px"
  space-14: "14px"
  space-16: "16px"
  space-17: "17px"
  space-18: "18px"
  space-20: "20px"
  space-22: "22px"
  space-24: "24px"
  space-25: "25px"
  space-28: "28px"
  space-29: "29px"
  space-30: "30px"
  space-32: "32px"
  space-40: "40px"
  space-45: "45px"
  space-48: "48px"
components:
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.surface}"
    typography: "{typography.button}"
    rounded: "{rounded.control}"
    padding: "10px 17px"
  button-primary-hover:
    backgroundColor: "{colors.accent-hover}"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.button}"
    rounded: "{rounded.control}"
    padding: "10px 17px"
  button-secondary-hover:
    backgroundColor: "{colors.subtle}"
  button-danger:
    backgroundColor: "{colors.danger}"
    textColor: "{colors.surface}"
    typography: "{typography.button}"
    rounded: "{rounded.control}"
    padding: "10px 17px"
  button-danger-hover:
    backgroundColor: "{colors.danger-hover}"
  button-danger-outline:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.danger-outline-text}"
    typography: "{typography.button}"
    rounded: "{rounded.control}"
    padding: "10px 17px"
  button-small:
    rounded: "{rounded.control}"
    padding: "7px 12px"
  icon-button:
    textColor: "{colors.muted}"
    rounded: "{rounded.control}"
    padding: "0"
    width: "42px"
    height: "42px"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "9px 11px"
    width: "100%"
  badge:
    backgroundColor: "{colors.badge-bg}"
    textColor: "{colors.badge-text}"
    typography: "{typography.badge}"
    rounded: "{rounded.badge}"
    padding: "3px 8px"
  application-panel:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.surface}"
    padding: "23px"
  notice:
    backgroundColor: "{colors.info-bg}"
    textColor: "{colors.info-text}"
    rounded: "{rounded.notice}"
    padding: "12px 14px"
  modal:
    textColor: "{colors.ink}"
    rounded: "{rounded.modal}"
    padding: "25px 28px"
    width: "540px"
---

# Design System: JobRadius

## Overview

JobRadius uses light neutral work surfaces, teal actions, Vietnamese-capable system typography and compact outlined controls. The confirmed direction values readable criteria, clear task layouts and visible next actions across candidate, employer and administrator screens. This document records the implemented system; it introduces no new visual identity or creative metaphor.

The interface stays restrained, practical and consistent across desktop/mobile and VI/EN. Most hierarchy comes from typography, spacing, borders and state text. The pinned page strategy and first-viewport composition remain in the `pinned-plan-v1` contract in `client/index.html`; they are not global composition rules.

**Key Characteristics:**

- Light neutral backgrounds with white working surfaces.
- Teal actions and selected navigation, with separate semantic status colors.
- System sans typography that preserves Vietnamese diacritics.
- Compact outlined controls, readable rows and explicit loading/error/empty states.
- Responsive task layouts with localized labels and accessible selected states.

Source of truth: `client/src/styles.css`, `shared.jsx`, `MapView.jsx`, `Search.jsx` and `App.jsx`. Frontmatter primitives are normative. Spacing names describe observed values, not CSS custom properties or a newly imposed mathematical scale. The finish review in `docs/design-review.md` has final disposition `ship`; FR-01 and FR-02 are resolved against `.local/visual-qa-verdict/manifest.json`.

## Colors

The palette combines muted green neutrals with a focused teal accent. Descriptive names below identify implemented roles; the frontmatter owns their values.

### Primary

- **Action Teal** (`accent`): primary buttons, links, brand accent, active top navigation and standard job pins. `accent-hover` darkens primary buttons on hover.
- **Keyboard Teal** (`focus`): the shared visible keyboard focus outline.

### Secondary

- **Selected Pin Orange** (`selected-pin`): enlarged selected job markers.
- **Search Point Blue** (`search-point`): the manually selected or GPS search origin. These map-specific colors are not alternate primary actions.

### Neutral

- **Page Mist** (`page`) and **White Surface** (`surface`): application background and working containers.
- **Deep Green Ink** (`ink`), **Muted Green Text** (`muted`) and **Field Label Ink** (`field-label`): main content, secondary copy and labels.
- **Quiet Border** (`line`) and **Soft Green Surface** (`subtle`): separators, boundaries and restrained hover/background treatment.
- **Control Border** and its hover variant: input boundaries. Secondary buttons have their own slightly greener border pair.
- **Selected Row Tint** and **Selected Row Outline**: connect the selected result with its map location. **Active Navigation Tint/Text** identify the role workspace destination.

### Semantic states

Danger colors identify destructive actions and invalid fields. Notice triples distinguish information, error and success through background, border and text. Status badges additionally use restrained green, blue, blue-violet, red and amber treatments from the existing status selectors. Every status has a translated text label; color alone never communicates its meaning.

## Typography

**Body and heading font:** Segoe UI with platform system and Arial fallbacks, using the exact frontmatter stack. There is no separate decorative display or mono family.

### Hierarchy

- **Headline:** page `h1`; balanced wrapping and slight negative tracking keep task titles compact.
- **Title:** section `h2`; moderate scale and semibold weight establish form/list groups.
- **Subheading:** `h3`; the body scale with semibold weight identifies smaller groups.
- **Body:** root size (15px), line height (1.55); the root becomes (14px) at the small-screen breakpoint. Form controls inherit this family and size.
- **Label:** semibold field labels; hints and errors use (0.84rem). Buttons use the button role; compact buttons use (0.88rem).
- **Badge:** compact semibold state text. Labels and buttons use sentence case rather than forced uppercase.

Page headings reduce to (1.8rem) on small screens; job detail headings use their own responsive sizes. Descriptive prose uses a line height of (1.8) and max-width of (75ch); page intros allow (76ch). Coordinates and numeric summaries use tabular numerals. Long titles, filenames and user content wrap where the implementation allows them; preserved prose keeps its line breaks.

## Layout

The shell is capped at (1544px). Desktop header and main content use horizontal padding (32px); main content starts with (34px) top padding and (64px) bottom padding. The footer caps at (1480px). The body minimum width is (320px).

Layouts use CSS grid and flexible rows. Role workspaces pair a (200px) navigation rail with flexible content and a (40px) gap. Detail, profile and application screens use different fixed secondary-column widths appropriate to their content. Forms use two equal columns with a horizontal gap (22px), then become single-column on small screens. Fields use a label/control gap (6px) and bottom margin (17px); action rows wrap with a gap (12px). No universal card grid is imposed.

The existing search surface has a filter/list/map grid with a gap (24px); its map is sticky at top (24px). This is a surface-specific pattern. The implemented responsive boundaries are:

- **At least 1500px:** broader search columns and gaps (28px); search map height (530px).
- **At most 1230px:** tighter columns, gaps and row padding; role rail narrows to (180px).
- **At most 1099px:** search becomes one column; explicit List/Map controls choose the visible region and filters move into a modal. Profile sections stack. Shell horizontal padding becomes (25px).
- **At most 850px:** top navigation becomes a button-controlled menu; role navigation wraps horizontally; detail columns stack and the search submit spans its grid.
- **At most 640px:** shell horizontal padding becomes (16px), forms/search inputs stack, role/action rows wrap, CV and application detail sections stack, and dialogs tighten padding to (20px).

Search map heights are (485px) by default, (500px) in the tablet layout and (410px) on small screens. Location-picker and detail maps have separate content-specific heights. Admin tables retain horizontal scrolling rather than compressing columns into unreadable text.

## Elevation & Depth

Most surfaces are flat: white backgrounds, fine borders and tonal selection establish structure. Shadows are confined to overlays, map controls/markers and the active mobile view button. There is no general card-hover lift.

### Shadow Vocabulary

- **Account menu:** `0 10px 30px #173c3917` separates the dropdown from content.
- **Dialog:** `0 16px 65px #122e2933` with backdrop `#1b353b66` establishes the modal layer.
- **Map marker/search origin:** `0 2px 7px #193b3a45` keeps small symbols legible on map tiles.
- **Map instruction:** `0 2px 8px #193b3a12` supports the white instruction overlay.
- **Active view toggle:** `0 2px 5px #173c3912` distinguishes the selected white button within its muted track.

## Shapes

Controls have gently curved corners (`control`), while compact badges use tighter corners (`badge`). Notices and segmented tracks use `notice`; dropdowns and tables use `dropdown`. Search/map/application panels use `surface`, and dialogs use `modal`. These radii vary by role rather than making every element a pill.

List rows share separators, with rounded outer ends rather than individually floating cards. Company monograms use softly rounded squares, including a larger variant. Map pins use a rotated teardrop silhouette; the search origin is circular. Borders are generally (1px); map symbols have white borders for separation from the map.

## Components

### Buttons

Compact, clear controls with an icon/text gap (8px), minimum height (44px), normal wrapping and frontmatter padding. Primary buttons use teal/white, secondary buttons use white/ink with a border, and destructive buttons use danger/white. Danger-outline buttons retain the white surface with a red boundary and text. Small buttons have minimum height (36px). Icon buttons are (42px) squares; text buttons use teal and underline on hover.

Primary and danger hover colors darken; secondary hover adds the subtle fill and stronger border. Background and border transitions last (0.16s ease). There is no additional authored pressed transform. Disabled buttons have opacity (0.5) and a not-allowed cursor. Pending mutations disable the action, change its translated text and expose progress/status copy.

### Inputs / Fields

Outlined white fields use a minimum height (43px), full available width and the control radius. Hover strengthens the border. Focus applies an accent outline (2px) with offset (2px) and an accent border; shared `:focus-visible` uses the keyboard teal outline (3px) with offset (3px). Invalid fields change the border to danger and show associated translated error text.

Every shared field has a visible label, generated ID, `aria-invalid` and, when needed, `aria-describedby`. Required markers accompany the label. Validation focuses the first invalid field. A pending form disables its fieldset with opacity (0.75). Textareas resize vertically; native selects and file inputs remain native controls. Coordinates provide numeric alternatives to map picking.

### Navigation

Top navigation uses muted semibold links; active links use teal and a bottom indicator (3px). Mobile navigation replaces that horizontal bar with a controlled menu and exposes `aria-expanded`. Workspace links use a tinted active surface, green active text and the control radius; they become wrapped rows on narrower screens. Keep the skip link and visible keyboard focus. The VI/EN selector remains accessible by its translated label.

### Badges / Notices

Badges are compact bordered labels, not filters or clickable chips. Status variants retain their translated state names. Notices use an icon where meaningful, readable text and semantic roles: errors are alerts; information/success are status messages. Loading uses static skeleton blocks with a status label. Empty/error panels explain the next action; retries reuse secondary buttons.

### Cards / Containers

The application panel uses the white surface, quiet border, surface radius and padding (23px), reduced to (20px) on small screens. Search panels and maps use the same restrained boundary language with their own internal layout. Job results remain a joined row list with title, company, salary, location/work metadata and explicit actions. Selected rows receive a tint and inset outline; they do not replace content with an image or decorative card.

### View selection / Maps

Mobile List/Map controls are native buttons in a translated named group, with complementary `aria-pressed` values. The active button has a white fill, teal text and a small shadow; inactive buttons remain muted on a subdued track. Keep focus visible and the visual state aligned with the hidden/visible region.

Map job markers are teal; selection increases the marker from (29px) to (34px) and changes it to orange. Shared-coordinate markers show a counter, while individual markers show a white dot. A blue circular search origin distinguishes the radius center. Every interactive marker receives a translated title and accessible name; job names include title/company, groups include count/coordinates, and search origins include coordinates. Zoom controls are localized in place when language changes. Tile failures show a readable status overlay and retain map controls. OpenStreetMap attribution remains visible.

### Dialogs / Motion / Localization

Native dialogs use bounded viewport width/height and scrolling; the standard width is (540px), with a wide variant (780px). Dialog headings label the dialog, close controls have translated names, Escape/backdrop dismissal is handled, and focus returns to the previous control after unmount.

CSS motion is restricted to short control state transitions. The `prefers-reduced-motion: reduce` rule disables CSS transition/animation and forces CSS scroll behavior to auto. That rule does not claim to override JavaScript or Leaflet viewport movement. Preserve the confirmed absence of heavy animation.

Default UI language is Vietnamese, with English available. Labels, validation, status text, marker/zoom names and view-state names follow locale changes. Number/currency/date formatting follows VI/EN locale; user-authored content remains as entered. Switching locale preserves mounted forms, selected files, filters and the session.

## Do's and Don'ts

### Do:

- **Do** reuse the light neutral surfaces, teal action and Vietnamese-capable system font stack.
- **Do** keep visible labels, keyboard focus, associated validation text and translated state names.
- **Do** adapt the existing task layouts to desktop/mobile and test both VI and EN labels.
- **Do** keep list/map selection visible and expose its state through the existing accessible buttons and marker labels.
- **Do** distinguish application status, destructive actions and map origins with text as well as their semantic colors.
- **Do** use borders and tonal fills for ordinary structure; reserve the observed shadows for their existing roles.

### Don't:

- **Don't** introduce marketing landing composition, charts or heavy animation into the confirmed application brief.
- **Don't** replace the system type with a decorative face that weakens Vietnamese readability.
- **Don't** turn a search-page strategy into a required global page metaphor or illustration style.
- **Don't** make status meaning or the selected result view depend on color alone.
- **Don't** auto-translate user-authored recruitment content or reset task state when language changes.
- **Don't** convert the joined job list into a universal floating-card pattern.

## Kỹ năng và CV viewer

Mode của các màn hình hồ sơ/ứng viên là Operate. Hồ sơ có editor kỹ năng dùng danh sách có thứ tự, nút thêm/xóa/đưa lên trước/về sau 44px và feedback status. Skill tag chỉ vừa nội dung, không kéo cả hàng và không là nút giả. List employer ưu tiên tên ứng viên rồi tin đã nộp và ba kỹ năng đầu; detail dùng snapshot, không hồ sơ hiện tại.

PDF viewer dùng dialog lớn, toolbar gọn với trang/zoom/vừa chiều rộng/download/VI–EN, viewport cuộn riêng và khối thông báo quyền ở dưới. Mobile dialog toàn màn hình; controls tự xuống hàng. Canvas chỉ render trang hiện tại, text layer cho chọn chữ; không thêm animation hay đồ họa trang trí. Escape trả focus về Xem CV; mở/đóng không reset form xử lý hồ sơ. Các trạng thái tải, lỗi/mật khẩu, PDF scan và hết quyền đều có nội dung Việt–Anh.

Token `control-border` hiện là #7d9592 và hover #657f7b, đạt tương phản ít nhất 3:1 với trắng. Các text/icon mới dùng ink, muted hoặc teal hiện có; focus giữ keyboard teal. Quota CV trình bày bằng số file và MiB thực, tính cả archive, không thêm biểu đồ.
