import "dotenv/config";
import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

const delay = (ms) => new Promise((res) => setTimeout(res, ms));

function normalize(name) {
  return name.trim().replace(/\s+/g, " ").toUpperCase();
}

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed: ${url}`);
  const data = await res.json();
  return data.Results || [];
}

async function main() {
  console.log("Fetching makes...");

  const makes = await fetchJson(
    "https://vpic.nhtsa.dot.gov/api/vehicles/GetMakesForVehicleType/car?format=json"
  );

  for (const make of makes) {
    const makeId = make.MakeId || make.Make_ID;
    const makeName = normalize(make.MakeName || make.Make_Name || "");

    if (!makeId || !makeName) continue;

    console.log(`✓ ${makeName}`);

    const { data: insertedMake, error: makeError } = await supabase
      .from("vehicle_makes")
      .upsert(
        {
          nhtsa_make_id: makeId,
          name: makeName,
        },
        { onConflict: "name" }
      )
      .select()
      .single();

    if (makeError) {
      console.error("Make error:", makeError);
      continue;
    }

    await delay(200);

    const models = await fetchJson(
      `https://vpic.nhtsa.dot.gov/api/vehicles/GetModelsForMakeId/${makeId}?format=json`
    );

    const uniqueModels = new Map();

    for (const m of models) {
      const name = normalize(m.Model_Name || "");
      if (!name) continue;

      uniqueModels.set(name, {
        make_id: insertedMake.id,
        nhtsa_model_id: m.Model_ID || null,
        name,
        vehicle_type: m.VehicleTypeName || "car",
      });
    }

    const rows = Array.from(uniqueModels.values());

    if (rows.length > 0) {
      const { error: modelError } = await supabase
        .from("vehicle_models")
        .upsert(rows, { onConflict: "make_id,name" });

      if (modelError) {
        console.error("Model error:", modelError);
      } else {
        console.log(`   → ${rows.length} models`);
      }
    }

    await delay(200);
  }

  console.log("✅ Import complete");
}

main().catch(console.error);