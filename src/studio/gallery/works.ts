/**
 * The framed pictures on the studio's front wall (PRD-006, ADR-013, ASSETS.md).
 *
 * THIS ONE FILE names the people on the wall: the historical photographers and their pictures, and
 * the studio's maker, whose own portrait hangs at the end of the line. To take the gallery down,
 * empty `GALLERY`: the frames, the plaques, the list in the Walk card and the section in "Privacy
 * and credits" all go with it, and nothing else changes (the room's baked light does not include
 * the frames, so no re-bake is needed either way). To take one picture down, remove its entry. A
 * test checks that no other source file names them, and that every entry's checksums match the files.
 *
 * Two kinds of entry, and the studio never blurs them:
 *
 * - "historical": a photograph downloaded from the institution that holds the print, not from a
 *   copy, kept unchanged in `gallery-originals/`. The served file is that original scaled down
 *   whole by `scripts/gallery-images.mjs`: no crop, no retouching, no toning. Licences are quoted
 *   as the holder states them; what could not be read is in ASSETS.md and is not repeated as fact.
 * - "maker": the portrait of the person who built the studio, supplied by them and hung at their
 *   request (2026-12-01). It is a present-day photograph, toned to sit with the old prints, and its
 *   plaque, card and credits say so: it is never presented as a historical print. The words about
 *   the maker are their own, chosen from what they supplied, and are published by their choice.
 *
 * Plain data: no three.js, React or DOM, so it is unit-tested (gallery.test.ts).
 */

export interface GalleryFile {
  /** In `public/studio/gallery/`. */
  name: string;
  /** Pixels. */
  w: number;
  h: number;
  bytes: number;
  sha256: string;
}

interface WorkBase {
  id: string;
  /** The name engraved on the plaque: the photographer of a historical picture, or the maker. */
  name: string;
  title: string;
  /** A historical picture: as the holder dates it. The maker's portrait: the span it marks, from the year the maker began writing code (their choice). */
  year: string;
  medium: string;
  /** The date the file was obtained (and, for a historical picture, its record and licence read). */
  read: string;
  original: { file: string; w: number; h: number; bytes: number; sha256: string };
  file: GalleryFile;
  /** What the picture shows, for people who cannot see it. */
  alt: string;
  /** The picture's height on the wall, metres. Its width follows from the file's proportion. Exhibition size, not the print's own. */
  heightM: number;
}

export interface HistoricalWork extends WorkBase {
  kind: "historical";
  /** Where and when the photographer lived or worked, as the holder's record gives it; empty when it gives none. */
  photographerNote: string;
  /** The institution that holds this print. */
  holder: string;
  accession: string;
  /** The holder's credit line for the object. */
  creditLine: string;
  /** The holder's page for the object. */
  page: string;
  /** The holder's own record, as read by machine on `read`. */
  record: string;
  /** The address the original was downloaded from. */
  image: string;
  /** The rights statement, as the holder gives it. */
  licence: string;
  /** Where that statement was read. */
  licenceSource: string;
}

export interface MakerPortrait extends WorkBase {
  kind: "maker";
  /** One line under the name on the card. */
  role: string;
  /** The card's rows, in the maker's own words (chosen from what they supplied). */
  about: { label: string; text: string }[];
  quote: string;
  /** What was done to the picture, said plainly wherever it is shown. */
  treatment: string;
  /** Whose picture it is, and what is not known about it. */
  rights: string;
}

export type GalleryWork = HistoricalWork | MakerPortrait;

/** No served picture is larger than this (a test enforces it): the gallery must stay small next to the room. */
export const GALLERY_LIMITS = { maxBytes: 200_000, maxSidePx: 1536, maxWorks: 5 } as const;

/**
 * The gallery's name (the owner's choice, 2026-12-01). Shown on the brass title plate at the left
 * end of the wall, as the Studio view's name, over the list in the Walk card and in "Privacy and
 * credits". Its meaning is from secondary sources, cited in ADR-013 ("The name").
 */
export const GALLERY_NAME = {
  name: "Sankofa",
  line: "Looking back to see forward.",
  /** One sentence, for the Walk card. */
  short: "Sankofa is an Akan word from Ghana: “go back and get it”.",
  /** The whole of it, for "Privacy and credits". */
  meaning:
    "The wall is called Sankofa, an Akan (Twi) word from Ghana that means “go back and get it”. It comes from the proverb “Se wo were fi na wosankofa a yenkyi”, “it is not wrong to go back for that which you have forgotten”, and its Adinkra symbol is a bird that looks back while it walks forward. Here it names a wall that goes back to photography’s early makers and ends with the person who built this studio, still becoming.",
} as const;

export const GALLERY_DIR = "/studio/gallery/";
export const galleryUrl = (w: GalleryWork) => `${GALLERY_DIR}${w.file.name}`;

const MET_LICENCE_SOURCE =
  "The Met's Collection API record for the object, and the API's documentation (metmuseum.github.io): the API gives “high resolution images (JPEG format) that are in the public domain”";

/** Hung left to right in this order: by date, so the maker's portrait (hung 2026) is last. */
export const GALLERY: GalleryWork[] = [
  {
    kind: "historical",
    id: "cameron-herschel",
    name: "Julia Margaret Cameron",
    photographerNote: "British, born India; Calcutta 1815–1879 Kalutara, Ceylon",
    title: "Sir John Herschel",
    year: "1867",
    medium: "Carbon print",
    holder: "The Metropolitan Museum of Art, New York",
    accession: "1981.1229.18",
    creditLine: "Robert O. Dougan Collection, Gift of Warner Communications Inc., 1981",
    page: "https://www.metmuseum.org/art/collection/search/263166",
    record: "https://collectionapi.metmuseum.org/public/collection/v1/objects/263166",
    image: "https://images.metmuseum.org/CRDImages/ph/original/DP295245.jpg",
    licence: "Public domain, as the Met’s collection record marks it",
    licenceSource: MET_LICENCE_SOURCE,
    read: "2026-11-30",
    original: { file: "01-cameron-herschel-met-1981.1229.18-DP295245.jpg", w: 2641, h: 3303, bytes: 1_615_302, sha256: "b37f539450bbecfafc695f396e44e444b5ba992dbf421b2d30cbef61c531aa71" },
    file: { name: "cameron-herschel.webp", w: 818, h: 1024, bytes: 38_144, sha256: "fe8955f76350dbe90223b537ee81fdcba565bbc1c35030455b3f0639edd7d74a" },
    alt: "A close portrait of an old man looking straight at the camera, his face lit from the side against a dark ground, white hair standing out around his head.",
    heightM: 0.7,
  },
  {
    kind: "historical",
    id: "muybridge-horse",
    name: "Eadweard Muybridge",
    photographerNote: "1830–1904",
    title: "The Horse in Motion",
    year: "1878",
    medium: "Albumen print on card",
    holder: "Library of Congress, Prints and Photographs Division, Washington, D.C.",
    accession: "LOT 3081, LC-DIG-ppmsca-06607",
    creditLine: "Library of Congress, Prints and Photographs Division, Washington, D.C.",
    page: "https://www.loc.gov/pictures/item/97502309/",
    record: "https://lccn.loc.gov/97502309/marcxml",
    image: "https://tile.loc.gov/storage-services/master/pnp/ppmsca/06600/06607u.tif",
    licence: "No known restrictions on publication",
    licenceSource: "The Library's catalogue record for the item (MARC field 540)",
    read: "2026-11-30",
    original: { file: "02-muybridge-horse-in-motion-loc-ppmsca-06607u.tif", w: 4352, h: 2713, bytes: 35_442_988, sha256: "1f84b62996956cd35b6807639747fe82677d680e2019470eff7e04d9f081cd2f" },
    file: { name: "muybridge-horse.webp", w: 1536, h: 957, bytes: 95_506, sha256: "aeaf6b1c2df165182fe36bf85373a99f5bdd0e9b9707e75cd8721892d5c8488f" },
    alt: "A printed card with twelve small photographs in three rows: a racehorse and rider in silhouette at successive moments of a gallop, against a wall of numbered lines. The last frame shows the horse standing.",
    heightM: 0.62,
  },
  {
    kind: "historical",
    id: "lutterodt-five-men",
    name: "Lutterodt and Son Studio",
    photographerNote: "Accra, Ghana (then the Gold Coast)",
    title: "Five Men",
    year: "ca. 1880–85",
    medium: "Albumen silver print from glass negative",
    holder: "The Metropolitan Museum of Art, New York",
    accession: "1999.184.1",
    creditLine: "Purchase, Ross Family Fund Gift, 1999",
    page: "https://www.metmuseum.org/art/collection/search/512837",
    record: "https://collectionapi.metmuseum.org/public/collection/v1/objects/512837",
    image: "https://images.metmuseum.org/CRDImages/ao/original/1999_184_1_Lutterodt_BT_recto_25Jun2015.jpg",
    licence: "Public domain, as the Met’s collection record marks it",
    licenceSource: MET_LICENCE_SOURCE,
    read: "2026-11-30",
    original: { file: "04-lutterodt-five-men-met-1999.184.1-recto-2015.jpg", w: 2084, h: 3059, bytes: 1_111_050, sha256: "10b65d826fbd46ecfb4d25dd6f7b7bdcc8c2151357845b4fa9fd9399e9eb9efb" },
    file: { name: "lutterodt-five-men.webp", w: 697, h: 1024, bytes: 57_192, sha256: "8e6b7711000866c6cd9cafde4443466c1b4bdf312b2514271544c6ffe3ecb6d4" },
    alt: "A studio group portrait of five men in front of a painted backdrop: one seated at the centre in a striped cloth with a pale hat on his knee, two standing behind him and two seated on the floor in front.",
    heightM: 0.7,
  },
  {
    kind: "historical",
    id: "hine-mechanic",
    name: "Lewis W. Hine",
    photographerNote: "American, 1874–1940",
    title: "Mechanic and Steam Pump",
    year: "1921",
    medium: "Gelatin silver print",
    holder: "The J. Paul Getty Museum, Los Angeles",
    accession: "84.XM.967.13",
    creditLine: "The J. Paul Getty Museum, Los Angeles",
    page: "https://www.getty.edu/art/collection/object/106RMJ",
    record: "https://data.getty.edu/museum/collection/object/e91bca0c-766c-45e8-8f98-68795ab43508",
    image: "https://media.getty.edu/iiif/image/9942951d-4cbd-4c72-9068-8b3854a83ae1/full/full/0/default.jpg",
    licence: "CC0 1.0 (public domain), through the Getty’s Open Content Program",
    licenceSource: "The image’s IIIF manifest (its rights field and rights statement) and the Open Content Program’s page",
    read: "2026-11-30",
    original: { file: "03-hine-mechanic-and-steam-pump-getty-84.XM.967.13.jpg", w: 3331, h: 4191, bytes: 2_070_794, sha256: "42c126138696c04b9da221fbe0b8504781a461366244c770a44ede10be08425e" },
    file: { name: "hine-mechanic.webp", w: 814, h: 1024, bytes: 67_112, sha256: "e6b80654096c8ad680cf8c31cef52c86ce25d4b45f66a5dad9c2aef501da9ade" },
    alt: "A young man in a sleeveless shirt bends over a large spanner, tightening a bolt on the round bolted cover of a steam pump that frames him.",
    heightM: 0.7,
  },
  {
    kind: "maker",
    id: "maker-portrait",
    name: "Evans Elabo",
    title: "The Art of Becoming",
    year: "2020–present",
    medium: "Photograph, toned in sepia",
    role: "A linguist turned software engineer, and the maker of this studio",
    about: [
      { label: "Background", text: "BA Linguistics and Communication Studies, Kwame Nkrumah University of Science and Technology. First Class Honours." },
      { label: "Practice", text: "Software engineering: building digital products, interfaces and systems." },
      { label: "Interests", text: "Language and intelligent systems: natural language processing, computational linguistics, and technology that serves communities in Ghana and across Africa." },
      { label: "Community", text: "Technology education and mentorship, including training persons with disabilities in web development and digital skills." },
      { label: "Status", text: "Work in progress. Still learning, still building, still becoming." },
    ],
    quote: "I have never been just one thing, and I don’t intend to become one.",
    treatment:
      "A present-day photograph, not a historical print. It is shown whole and scaled down, and at Evans’s own request it is toned in sepia, with a soft vignette and a little grain, to sit with the old prints beside it.",
    rights: "The picture is Evans’s own: a studio portrait Evans commissioned and paid for, supplied for this studio. The studio that took it, and the date, are not recorded here.",
    read: "2026-12-01",
    original: { file: "05-elabo-portrait-supplied-by-owner.jpg", w: 1024, h: 1024, bytes: 142_246, sha256: "551443f21e79cc82f67d92d5b782884c17bce0347fcc523d54729e29c97a6aa2" },
    file: { name: "maker-portrait.webp", w: 1024, h: 1024, bytes: 79_756, sha256: "dc370741869dd4351c80b932b166d090eee01811d2e2f98f0e185a80ba946a6a" },
    alt: "A portrait of a man in glasses and a short-sleeved T-shirt with a pair of wings printed on the chest, arms folded, looking at the camera against a plain studio background. The picture is toned brown like an old print.",
    heightM: 0.62,
  },
];

/** The historical photographs, in hanging order. */
export const HISTORICAL: HistoricalWork[] = GALLERY.filter((w): w is HistoricalWork => w.kind === "historical");
/** The maker's portrait, if it is hung. */
export const MAKER: MakerPortrait | null = GALLERY.find((w): w is MakerPortrait => w.kind === "maker") ?? null;

/** The two lines engraved on a work's plaque. */
export const plaqueLines = (w: GalleryWork): [string, string] => [w.name.toUpperCase(), `${w.title}, ${w.year}`];

/** One line that says who made it, what it is and who holds it. */
export const creditOf = (w: HistoricalWork) => `${w.name}, ${w.title}, ${w.year}. ${w.medium}. ${w.holder}, ${w.accession}.`;

/** What "Privacy and credits" says about the historical photographs. Shown only when some are hung. */
export const GALLERY_DISCLAIMER =
  "These are reproductions of historical photographs, hung to honour the people who made them. Each file was downloaded from the institution that holds the print, which gives it as public domain or without known restrictions, and is shown whole, scaled down, with nothing cropped or retouched. They are shown larger than the prints themselves. The studio is not connected to, approved by or endorsed by any of these institutions, and they hold the originals and the authoritative records. A museum’s public-domain statement is made under United States law; the law where you are may differ. The pictures are part of the studio and are never sent anywhere; nothing you make here is added to them.";

/** Said once, where the people in the pictures are concerned. */
export const GALLERY_RESPECT =
  "The people in these pictures are shown as the photographers recorded them. The five men in the Accra portrait are not named in the museum’s record.";

/** What "Privacy and credits" says about the maker's portrait. Shown only when it is hung. */
export const makerDeclaration = (m: MakerPortrait) =>
  `Last in the line hangs a portrait of ${m.name}, who built this studio: ${m.title}, ${m.year}. ${m.treatment} ${m.rights} The words on its card are Evans’s own, published here by choice; nothing else about any person is collected or kept by the studio.`;
