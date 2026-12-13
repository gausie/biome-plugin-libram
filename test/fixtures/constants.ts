declare function $item(s: TemplateStringsArray): unknown;
declare function $items(s: TemplateStringsArray): unknown;
declare function $effects(s: TemplateStringsArray): unknown;
declare function $skill(s: TemplateStringsArray): unknown;

// valid
$item`seal tooth`;
$items`seal tooth, helmet turtle`;
$effects`And Your Family\, Too`;
$item`none`;
$item``;

// capitalization
$item`Seal Tooth`;
// entities
$item`jaba&ntilde;ero pepper`;
// unique prefix
$skill`Saucestor`;
// ambiguous
$skill`Summon`;
// unrecognized
$item`not a real item at all`;
// separator
$items`seal tooth,helmet turtle`;
// several problems, with an escaped comma
$effects`and your family\, too,  Seal Tooth`;
// templates with expressions are skipped
const x = "a";
$item`${x}`;
