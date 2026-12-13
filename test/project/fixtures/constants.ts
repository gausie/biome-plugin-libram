declare function $item(s: TemplateStringsArray): unknown;
declare function $items(s: TemplateStringsArray): unknown;
declare function $effects(s: TemplateStringsArray): unknown;
declare function $skill(s: TemplateStringsArray): unknown;
declare function $monster(s: TemplateStringsArray): unknown;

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
$skill`Liver`;
// unrecognized
$item`not a real item at all`;
// separator
$items`seal tooth,helmet turtle`;
// several problems, with an escaped comma
$effects`and your family\, too,  Seal Tooth`;
// one name per line
$items`
  seal tooth,
  helmet turtle,
`;
$items`
  Seal Tooth ,
  helmet turtle
`;
// padding on a single name
$item` seal tooth `;
// trailing comma on one line
$items`seal tooth, helmet turtle,`;
// names that differ only in case
$monster`spider queen`;
$monster`Spider Queen`;
// templates with expressions are skipped
const x = "a";
$item`${x}`;
