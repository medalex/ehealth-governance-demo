// Demo data, entered through the same APIs as the portals, so that it is like data entered by hand: it is
// revoked and added to in the portals as usual. Runs once after the stack starts and does nothing unless
// switched on:
//   SEED_CONSENTS=true  Emily Carter (e.carter) consents to hospital-1 for its own records, lab-1 and phr-1, and
//                       to lab-1 for its own records (so that the lab may store her results). A consent she
//                       already has is left as it is.
const PATIENT_API = process.env.PATIENT_API_URL ?? 'http://patient-api:3001';
const on = (name) => (process.env[name] ?? '').trim().toLowerCase() === 'true';

const CONSENTS = [
  { organizationId: 'hospital-1', custodianId: 'hospital-1' },
  { organizationId: 'hospital-1', custodianId: 'lab-1' },
  { organizationId: 'hospital-1', custodianId: 'phr-1' },
  { organizationId: 'lab-1', custodianId: 'lab-1' },
];

// The API may still be starting: try again every 5 s for up to 5 minutes.
async function retry(what, fn, attempts = 60, pauseMs = 5000) {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (e) {
      if (i >= attempts) throw new Error(`${what}: ${e.message}`);
      await new Promise((r) => setTimeout(r, pauseMs));
    }
  }
}

async function seedConsents() {
  const session = await retry('sign-in as e.carter', async () => {
    const r = await fetch(`${PATIENT_API}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: 'e.carter', password: 'demo' }),
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json();
  });
  const headers = { Authorization: `Bearer ${session.accessToken}`, 'Content-Type': 'application/json' };
  const patientId = session.patient.id;

  const r = await fetch(`${PATIENT_API}/api/consents/patient/${encodeURIComponent(patientId)}`, { headers });
  if (!r.ok) throw new Error(`reading the consents: HTTP ${r.status}`);
  const existing = await r.json();

  let failed = 0;
  for (const c of CONSENTS) {
    const name = `${c.organizationId} → ${c.custodianId}`;
    if (existing.some((e) => e.organizationId === c.organizationId && (e.custodianId ?? e.organizationId) === c.custodianId)) {
      console.log(`consent ${name}: already there`);
      continue;
    }
    const created = await fetch(`${PATIENT_API}/api/consents`, { method: 'POST', headers, body: JSON.stringify(c) });
    const body = await created.json().catch(() => ({}));
    const inDkg = Boolean(body.dkgUal);
    if (!created.ok || !inDkg) failed++;
    console.log(`consent ${name}: HTTP ${created.status}, ${inDkg ? 'in DKG' : 'NOT in DKG (MFSSIA will refuse access)'}`);
  }
  return failed;
}

let failed = 0;
if (on('SEED_CONSENTS')) {
  try {
    failed += await seedConsents();
  } catch (e) {
    console.error(`consents not seeded: ${e.message}`);
    failed++;
  }
} else {
  console.log('SEED_CONSENTS is not true: no consents seeded');
}
process.exit(failed ? 1 : 0);
