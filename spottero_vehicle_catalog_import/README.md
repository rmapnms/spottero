# Spottero Vehicle Catalog Import

This package imports vehicle makes/models from the public NHTSA vPIC API into Supabase.

Source: NHTSA vPIC API. It is public and does not require an API key, but it has automated traffic controls, so the script imports slowly and safely.

## Files

- `supabase/vehicle_catalog_schema.sql`
- `scripts/importVehicleCatalog.ts`

## Environment variables needed

Create a `.env` file in your project root:

```env
SUPABASE_URL=https://YOUR_PROJECT_ID.supabase.co
SUPABASE_SERVICE_ROLE_KEY=YOUR_SERVICE_ROLE_KEY
```

Use the **service role key** only locally. Never put it inside App.tsx.

## Install script dependencies

```bash
npm install dotenv
```

You already have `@supabase/supabase-js`, so you should not need to install it again.

## Step 1: Run SQL in Supabase

Open Supabase → SQL Editor → paste:

```sql
-- contents of supabase/vehicle_catalog_schema.sql
```

Run it.

## Step 2: Run the importer

From your project root:

```bash
npx ts-node scripts/importVehicleCatalog.ts
```

If you do not have ts-node:

```bash
npm install -D ts-node
npx ts-node scripts/importVehicleCatalog.ts
```

## Step 3: Verify data

Run in Supabase SQL Editor:

```sql
select count(*) from public.vehicle_makes;
select count(*) from public.vehicle_models;

select m.name as make, count(vm.id) as models
from public.vehicle_makes m
left join public.vehicle_models vm on vm.make_id = m.id
group by m.name
order by models desc
limit 20;
```

## Step 4: App changes

After import, App.tsx should read:
- makes from `public.vehicle_makes`
- models from `public.vehicle_models` where `make_id = selectedMakeId`

Suggested UI flow:
1. Select year
2. Select make
3. Select model
4. Select color
5. Enter license plate

This prevents messy user-entered make/model text.
