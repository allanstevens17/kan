// Fork addition: what a board can have behind it. The keys below are what the
// database and the API store; how each one is drawn lives in the web app
// (apps/web/src/utils/boardBackground.ts).
export const boardGradients = [
  "bubble",
  "snow",
  "ocean",
  "crystal",
  "rainbow",
  "peach",
  "flower",
  "earth",
  "alien",
  "volcano",
] as const;

export type BoardGradient = (typeof boardGradients)[number];

export const boardSolidColours = [
  "blue",
  "orange",
  "green",
  "red",
  "purple",
  "pink",
  "lime",
  "sky",
  "gray",
] as const;

export type BoardSolidColour = (typeof boardSolidColours)[number];

export interface BoardPhoto {
  photoId: string;
  /** Always on images.unsplash.com: Unsplash asks for photos to be served from there. */
  url: string;
  authorName: string;
  authorUsername: string;
}

// What the board row holds. An uploaded image keeps its storage key here, so
// the board still shows it after the image leaves the workspace's library.
export type BoardBackground =
  | { type: "gradient"; key: BoardGradient }
  | { type: "colour"; key: BoardSolidColour }
  | ({ type: "photo" } & BoardPhoto)
  | { type: "upload"; imagePublicId: string; s3Key: string };

const photo = (
  id: string,
  photoId: string,
  authorName: string,
  authorUsername: string,
): BoardPhoto => ({
  photoId,
  url: `https://images.unsplash.com/photo-${id}`,
  authorName,
  authorUsername,
});

// Offered before anyone searches, and when no Unsplash key is set. Picked and
// credited by hand from unsplash.com on 2026-12-31.
export const starterPhotos: readonly BoardPhoto[] = [
  photo(
    "1730728796775-a96019edcddf",
    "D8HhPRkTgr8",
    "Samantha Fortney",
    "goldencoastlife",
  ),
  photo(
    "1764954967900-423d417bbfbc",
    "EJNIPAFKHLc",
    "Rowan Heuvel",
    "insolitus",
  ),
  photo(
    "1619892127776-08a763bfe34c",
    "iJgmwXLc35g",
    "Tyrone Sanders",
    "tyronesand",
  ),
  photo(
    "1765220975667-52c898b8e14c",
    "0nqD6F046b0",
    "Samantha Fortney",
    "goldencoastlife",
  ),
  photo(
    "1581507744157-934e0475b37a",
    "ei6rRkX80s0",
    "Kelsey Schisler",
    "kelseybirdcreative",
  ),
  photo("1533852990198-bdd4082bf8c0", "q86md0sqdBA", "David", "davidmartinjr"),
  photo(
    "1678219284397-bf6ec4530d76",
    "HFXDxY-RVUQ",
    "Nicholas Mullins",
    "nmullins",
  ),
  photo(
    "1657052203202-f24c647bcd21",
    "KpW0pV2PTEE",
    "Matt Benson",
    "mattgyver",
  ),
  photo(
    "1600218223659-0d66b0258e74",
    "gCkvtLNIYdM",
    "Andrew Shelley",
    "andrewshelley",
  ),
  photo("1593458819983-23713d2015e8", "-_ciMTKzBus", "Ryan Arnst", "ryanarnst"),
  photo(
    "1584237863847-b21b4f7ccd4f",
    "7FprFl6VIu8",
    "Joseph Daniel",
    "joseph_h",
  ),
  {
    photoId: "x_RB1PF7ePA",
    url: "https://images.unsplash.com/flagged/photo-1557296126-953ce119454c",
    authorName: "Sarah Olive",
    authorUsername: "taffy_apple",
  },
  photo(
    "1539073117231-a9a7a4a46fe1",
    "Vyf873nsaxs",
    "Thanuj Mathew",
    "thanujmathew",
  ),
  photo(
    "1636014470337-fd160bee5530",
    "NeHJ2XYA174",
    "Lara Baeriswyl",
    "larabaeri",
  ),
  photo(
    "1716986463076-5e826f49e90e",
    "fShOxdlmGr8",
    "Vera Mezhvynskiy",
    "veramezh",
  ),
  photo("1767714574282-360895f5c148", "k2C4KkzCMI8", "jony Y", "langdima"),
  photo(
    "1725715443661-7b447bb357dc",
    "g3PeYCK_Z98",
    "Elias Kipfer",
    "aessuproduction",
  ),
  photo(
    "1725917482759-435bfa3d8d93",
    "BQ3U1c4jbtc",
    "The New York Public Library",
    "nypl",
  ),
  photo("1603477849227-705c424d1d80", "jmkMl20jNS0", "Ittemaldiviano", "itte"),
  photo(
    "1541417904950-b855846fe074",
    "atSUvc1hMwk",
    "Nattu Adnan",
    "reallynattu",
  ),
  photo("1432889490240-84df33d47091", "07mSKrzKiRw", "Chor Tsang", "chortsang"),
  photo("1532204153975-d02c743d220b", "eaI3VpRnMbw", "Nick Kane", "nickkane"),
  photo("1500964757637-c85e8a162699", "twukN12EN7c", "simon", "simon_berger"),
  photo(
    "1612441804231-77a36b284856",
    "I_n_b44cqhk",
    "Simon Lohmann",
    "slohmann",
  ),
  photo(
    "1760301269447-fbc82b5a8d14",
    "mmcSaJrRuCM",
    "Gantavya Bhatt",
    "gbhatt_2",
  ),
  photo(
    "1787035957656-4fdf60760685",
    "d7Bvh_2cFnA",
    "Pascal Debrunner",
    "debrupas",
  ),
  photo(
    "1497436072909-60f360e1d4b1",
    "mawU2PoJWfU",
    "Andreas Gücklhorn",
    "draufsicht",
  ),
  photo(
    "1510694853838-e4a8c978f518",
    "3SYi9YfTXdU",
    "shayd johnson",
    "xshaydx",
  ),
  photo(
    "1620641788421-7a1c342ea42e",
    "nY14Fs8pxT8",
    "Milad Fakurian",
    "fakurian",
  ),
  photo(
    "1789389212607-12812d15ddc0",
    "KdwHKQr2Ibw",
    "Suli Eschmann",
    "suliphotography",
  ),
];
