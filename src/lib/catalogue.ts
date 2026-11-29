// Ready-made suggestions for the Add Product form. Safe to import in client components.
//
// ⚠ GST rates and HSN codes are SUGGESTIONS based on the GST 2.0 rates effective
// 22 Sep 2025. Distributors must confirm with their CA; the form lets them change both.

/** GST Unique Quantity Codes (UQC) commonly used by FMCG distributors. */
export const UNITS = [
  { code: "PCS", label: "Pieces" },
  { code: "PAC", label: "Packs / packets" },
  { code: "NOS", label: "Numbers" },
  { code: "BOX", label: "Box" },
  { code: "CTN", label: "Carton" },
  { code: "BTL", label: "Bottle" },
  { code: "JAR", label: "Jar" },
  { code: "TUB", label: "Tube" },
  { code: "TIN", label: "Tin" },
  { code: "BAG", label: "Bag" },
  { code: "DOZ", label: "Dozen" },
  { code: "BDL", label: "Bundle" },
  { code: "SET", label: "Set" },
  { code: "ROL", label: "Roll" },
  { code: "KGS", label: "Kilogram" },
  { code: "GMS", label: "Gram" },
  { code: "LTR", label: "Litre" },
  { code: "MLT", label: "Millilitre" },
] as const;

/** Rates offered in the dropdown. 12 and 28 still validate so older bills keep working. */
export const GST_CHOICES = [0, 5, 18, 40] as const;
export const GST_ALLOWED = [0, 5, 12, 18, 28, 40];

export const CATEGORIES = [
  { name: "Snacks", hsn: "2106", gst: 5 },
  { name: "Chips", hsn: "2005", gst: 5 },
  { name: "Biscuits", hsn: "1905", gst: 5 },
  { name: "Chocolates", hsn: "1806", gst: 5 },
  { name: "Noodles & pasta", hsn: "1902", gst: 5 },
  { name: "Sauces & spreads", hsn: "2103", gst: 5 },
  { name: "Tea & coffee", hsn: "0902", gst: 5 },
  { name: "Soaps", hsn: "3401", gst: 5 },
  { name: "Shampoo & hair oil", hsn: "3305", gst: 5 },
  { name: "Toothpaste & oral care", hsn: "3306", gst: 5 },
  { name: "Lotions & creams", hsn: "3304", gst: 18 },
  { name: "Detergents", hsn: "3402", gst: 18 },
  { name: "Personal care", hsn: "3307", gst: 18 },
] as const;

export type CatalogueItem = {
  name: string;
  brand: string;
  category: string;
  unit: string;
  caseUnit: string;
  packSize: number;
};

const item = (name: string, brand: string, category: string, packSize: number, unit = "PAC", caseUnit = "CTN"): CatalogueItem => ({
  name, brand, category, unit, caseUnit, packSize,
});

// Typical pack sizes; distributors can edit any field after picking.
export const CATALOGUE: CatalogueItem[] = [
  item("Lays Classic Salted 52g", "Lays", "Chips", 48),
  item("Lays Magic Masala 52g", "Lays", "Chips", 48),
  item("Lays American Style Cream & Onion 52g", "Lays", "Chips", 48),
  item("Lays Chile Limon 52g", "Lays", "Chips", 48),
  item("Kurkure Masala Munch 75g", "Kurkure", "Snacks", 48),
  item("Kurkure Solid Masti 75g", "Kurkure", "Snacks", 48),
  item("Uncle Chipps Spicy Treat 50g", "Uncle Chipps", "Chips", 48),
  item("Bingo Mad Angles Achaari Masti 66g", "Bingo", "Snacks", 60),
  item("Bingo Tedhe Medhe Masala Tadka 78g", "Bingo", "Snacks", 60),
  item("Bingo Original Style Salted 52g", "Bingo", "Chips", 60),
  item("Haldiram's Aloo Bhujia 200g", "Haldiram's", "Snacks", 40),
  item("Haldiram's Moong Dal 200g", "Haldiram's", "Snacks", 40),
  item("Parle-G 250g", "Parle", "Biscuits", 40),
  item("Parle Monaco 75g", "Parle", "Biscuits", 72),
  item("Parle Hide & Seek 100g", "Parle", "Biscuits", 60),
  item("Britannia Good Day Cashew 200g", "Britannia", "Biscuits", 36),
  item("Britannia Marie Gold 250g", "Britannia", "Biscuits", 36),
  item("Britannia Bourbon 150g", "Britannia", "Biscuits", 48),
  item("Sunfeast Dark Fantasy Choco Fills 75g", "Sunfeast", "Biscuits", 48),
  item("Sunfeast Mom's Magic Cashew & Almond 200g", "Sunfeast", "Biscuits", 36),
  item("Oreo Original 120g", "Oreo", "Biscuits", 48),
  item("Cadbury Dairy Milk 50g", "Cadbury", "Chocolates", 96, "PCS", "BOX"),
  item("Cadbury Dairy Milk Silk 60g", "Cadbury", "Chocolates", 72, "PCS", "BOX"),
  item("Cadbury 5 Star 40g", "Cadbury", "Chocolates", 120, "PCS", "BOX"),
  item("Cadbury Perk 13g", "Cadbury", "Chocolates", 240, "PCS", "BOX"),
  item("Nestle KitKat 4 Finger 37g", "Nestle", "Chocolates", 96, "PCS", "BOX"),
  item("Nestle Munch 23g", "Nestle", "Chocolates", 240, "PCS", "BOX"),
  item("Maggi 2-Minute Masala Noodles 70g", "Maggi", "Noodles & pasta", 96),
  item("Yippee Magic Masala Noodles 70g", "Sunfeast", "Noodles & pasta", 96),
  item("Kissan Fresh Tomato Ketchup 500g", "Kissan", "Sauces & spreads", 24, "BTL"),
  item("Red Label Tea 250g", "Brooke Bond", "Tea & coffee", 48),
  item("Lux Soft Touch Soap 100g", "Lux", "Soaps", 72, "PCS"),
  item("Lifebuoy Total 10 Soap 100g", "Lifebuoy", "Soaps", 72, "PCS"),
  item("Dettol Original Soap 125g", "Dettol", "Soaps", 72, "PCS"),
  item("Santoor Sandal & Turmeric Soap 100g", "Santoor", "Soaps", 72, "PCS"),
  item("Mysore Sandal Soap 125g", "Mysore Sandal", "Soaps", 72, "PCS"),
  item("Medimix Ayurvedic Soap 125g", "Medimix", "Soaps", 72, "PCS"),
  item("Clinic Plus Shampoo 175ml", "Clinic Plus", "Shampoo & hair oil", 36, "BTL"),
  item("Head & Shoulders Shampoo 180ml", "Head & Shoulders", "Shampoo & hair oil", 36, "BTL"),
  item("Parachute Coconut Oil 250ml", "Parachute", "Shampoo & hair oil", 48, "BTL"),
  item("Colgate Strong Teeth 200g", "Colgate", "Toothpaste & oral care", 48, "TUB"),
  item("Pepsodent Germicheck 150g", "Pepsodent", "Toothpaste & oral care", 48, "TUB"),
  item("Nivea Body Lotion Nourishing 200ml", "Nivea", "Lotions & creams", 24, "BTL"),
  item("Vaseline Intensive Care Deep Moisture 300ml", "Vaseline", "Lotions & creams", 24, "BTL"),
  item("Ponds Light Moisturiser 75ml", "Ponds", "Lotions & creams", 48, "BTL"),
  item("Boroplus Antiseptic Cream 40ml", "Boroplus", "Lotions & creams", 96, "TUB"),
  item("Fair & Lovely / Glow & Lovely 50g", "Glow & Lovely", "Lotions & creams", 72, "TUB"),
  item("Surf Excel Easy Wash 1kg", "Surf Excel", "Detergents", 12, "BAG"),
  item("Rin Detergent Bar 250g", "Rin", "Detergents", 72, "PCS"),
  item("Vim Dishwash Bar 300g", "Vim", "Detergents", 48, "PCS"),
];

export const BRANDS = [...new Set(CATALOGUE.map((c) => c.brand))].sort();

export function categoryDefaults(name: string) {
  return CATEGORIES.find((c) => c.name.toLowerCase() === name.trim().toLowerCase());
}
