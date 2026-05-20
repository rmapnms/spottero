import "dotenv/config";
import { createClient } from "@supabase/supabase-js";

type NhtsaMake = {
  MakeId?: number;
  Make_ID?: number;
  MakeName?: string;
  Make_Name?: string;
};

type NhtsaModel = {
  Make_ID?: number;
  Make_Name?: string;
  Model_ID?: number;
  Model_Name?: string;
  VehicleTypeName?: string;
};

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  throw new Error(
    "Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY. Add them to your .env file."
  );
}

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});

const VEHICLE_TYPE = "car";
const REQUEST_DELAY_MS = 250;

// Keep importer practical for MVP. Increase this later if you want.
const ALLOWED_MAKES = new Set([
  "ABARTH",
  "ACURA",
  "ALFA ROMEO",
  "AUDI",
  "BENTLEY",
  "BMW",
  "BUICK",
  "CADILLAC",
  "CHEVROLET",
  "CHRYSLER",
  "CITROEN",
  "DACIA",
  "DODGE",
  "DS",
  "FIAT",
  "FORD",
  "GENESIS",
  "GMC",
  "HONDA",
  "HYUNDAI",
  "INFINITI",
  "JAGUAR",
  "JEEP",
  "KIA",
  "LAND ROVER",
  "LEXUS",
  "LINCOLN",
  "MASERATI",
  "MAZDA",
  "MERCEDES-BENZ",
  "MINI",
  "MITSUBISHI",
  "NISSAN",
  "OPEL",
  "PEUGEOT",
  "PORSCHE",
  "RAM",
  "RENAULT",
  "SEAT",
  "SKODA",
  "SMART",
  "SUBARU",
  "SUZUKI",
  "TESLA",
  "TOYOTA",
  "VOLKSWAGEN",
  "VOLVO",
]);

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizeName(value: string) {
  return value.trim().replace(/\s+/g, " ").toUpperCase();
}

async function fetchJson<T>(url: string): Promise<T[]> {
  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`NHTSA request failed ${response.status}: ${url}`);
  }

  const data = await response.json();

  if (!Array.isArray(data.Results)) {
    return [];
  }

  return data.Results as T[];
}

async function upsertMake(make: { nhtsa_make_id: number; name: string }) {
  const { data, error } = await supabase
    .from("vehicle_makes")
    .upsert(make, { onConflict: "name" })
    .select("id, name")
    .single();

  if (error) throw error;
  return data;
}

async function upsertModels(
  makeId: string,
  models: Array<{
    nhtsa_model_id: number | null;
    name: string;
    vehicle_type: string | null;
  }>
) {
  if (models.length === 0) return;

  const rows = models.map((model) => ({
    make_id: makeId,
    ...model,
  }));

  const { error } = await supabase
    .from("vehicle_models")
    .upsert(rows, { onConflict: "make_id,name" });

  if (error) throw error;
}

async function main() {
  console.log("Fetching makes from NHTSA...");

  const makesUrl =
    `https://vpic.nhtsa.dot.gov/api/vehicles/GetMakesForVehicleType/${encodeURIComponent(
      VEHICLE_TYPE
    )}?format=json`;

  const rawMakes = await fetchJson<NhtsaMake>(makesUrl);

  const makes = rawMakes
    .map((item) => {
      const nhtsa_make_id = item.MakeId ?? item.Make_ID ?? 0;
      const rawName = item.MakeName ?? item.Make_Name ?? "";
      return {
        nhtsa_make_id,
        name: normalizeName(rawName),
      };
    })
    .filter((make) => make.nhtsa_make_id > 0 && ALLOWED_MAKES.has(make.name))
    .sort((a, b) => a.name.localeCompare(b.name));

  console.log(`Importing ${makes.length} makes...`);

  for (const make of makes) {
    const savedMake = await upsertMake(make);
    console.log(`✓ ${savedMake.name}`);

    await sleep(REQUEST_DELAY_MS);

    const modelsUrl =
      `https://vpic.nhtsa.dot.gov/api/vehicles/GetModelsForMakeId/${make.nhtsa_make_id}` +
      `?format=json`;

    const rawModels = await fetchJson<NhtsaModel>(modelsUrl);

    const uniqueModels = new Map<string, {
      nhtsa_model_id: number | null;
      name: string;
      vehicle_type: string | null;
    }>();

    for (const item of rawModels) {
      const name = normalizeName(item.Model_Name ?? "");
      if (!name) continue;

      uniqueModels.set(name, {
        nhtsa_model_id: item.Model_ID ?? null,
        name,
        vehicle_type: item.VehicleTypeName ?? VEHICLE_TYPE,
      });
    }

    const models = [...uniqueModels.values()].sort((a, b) =>
      a.name.localeCompare(b.name)
    );

    await upsertModels(savedMake.id, models);
    console.log(`  imported ${models.length} models`);

    await sleep(REQUEST_DELAY_MS);
  }

  console.log("Done.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
