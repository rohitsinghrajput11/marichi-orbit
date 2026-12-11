import mongoose from 'mongoose';

const SRC = 'mongodb+srv://rohit:DAU9CZTQKejpbpM7@cluster0.qpicopi.mongodb.net/test';
const DST = 'mongodb+srv://rohit:DAU9CZTQKejpbpM7@cluster0.qpicopi.mongodb.net/marichi-orbit';

const src = mongoose.createConnection(SRC);
const dst = mongoose.createConnection(DST);
await src.asPromise();
await dst.asPromise();
console.log('Connected to both DBs');

const srcOrg = await src.db.collection('organizations').findOne({});
const dstOrg = await dst.db.collection('organizations').findOne({});
const srcOrgId = srcOrg._id.toString();
const dstOrgId = dstOrg._id.toString();
console.log('Src org:', srcOrg.name, srcOrgId);
console.log('Dst org:', dstOrg.name, dstOrgId);

function remapId(val) {
  if (!val) return val;
  if (val.toString() === srcOrgId) return new mongoose.Types.ObjectId(dstOrgId);
  return val;
}

function remapDoc(doc) {
  const d = { ...doc };
  if (d.orgId) d.orgId = remapId(d.orgId);
  if (d.scopeId && d.scopeType === 'organization') d.scopeId = remapId(d.scopeId);
  return d;
}

// --- USERS (merge by email) ---
const srcUsers = await src.db.collection('users').find({}).toArray();
let userIdMap = {};
for (const u of srcUsers) {
  const existing = await dst.db.collection('users').findOne({ email: u.email });
  if (existing) {
    userIdMap[u._id.toString()] = existing._id.toString();
    console.log('User exists:', u.email);
  } else {
    const doc = remapDoc(u);
    await dst.db.collection('users').insertOne(doc);
    userIdMap[u._id.toString()] = u._id.toString();
    console.log('Migrated user:', u.email);
  }
}

// --- CLIENTS (merge by name) ---
const srcClients = await src.db.collection('clients').find({}).toArray();
let clientIdMap = {};
for (const c of srcClients) {
  const existing = await dst.db.collection('clients').findOne({ name: c.name, orgId: new mongoose.Types.ObjectId(dstOrgId) });
  if (existing) {
    clientIdMap[c._id.toString()] = existing._id.toString();
    console.log('Client exists:', c.name);
  } else {
    const doc = remapDoc(c);
    if (doc.createdBy) doc.createdBy = new mongoose.Types.ObjectId(userIdMap[doc.createdBy.toString()] ?? doc.createdBy.toString());
    await dst.db.collection('clients').insertOne(doc);
    clientIdMap[c._id.toString()] = c._id.toString();
    console.log('Migrated client:', c.name);
  }
}

// --- WORKSPACES (merge by name) ---
const srcWorkspaces = await src.db.collection('workspaces').find({}).toArray();
let wsIdMap = {};
for (const w of srcWorkspaces) {
  const existing = await dst.db.collection('workspaces').findOne({ name: w.name, orgId: new mongoose.Types.ObjectId(dstOrgId) });
  if (existing) {
    wsIdMap[w._id.toString()] = existing._id.toString();
    console.log('Workspace exists:', w.name);
  } else {
    const doc = remapDoc(w);
    await dst.db.collection('workspaces').insertOne(doc);
    wsIdMap[w._id.toString()] = w._id.toString();
    console.log('Migrated workspace:', w.name);
  }
}

// --- TEAMS (merge by name) ---
const srcTeams = await src.db.collection('teams').find({}).toArray();
for (const t of srcTeams) {
  const existing = await dst.db.collection('teams').findOne({ name: t.name, orgId: new mongoose.Types.ObjectId(dstOrgId) });
  if (existing) {
    console.log('Team exists:', t.name);
  } else {
    const doc = remapDoc(t);
    if (doc.memberIds) doc.memberIds = doc.memberIds.map(id => new mongoose.Types.ObjectId(userIdMap[id.toString()] ?? id.toString()));
    if (doc.leadId) doc.leadId = new mongoose.Types.ObjectId(userIdMap[doc.leadId.toString()] ?? doc.leadId.toString());
    await dst.db.collection('teams').insertOne(doc);
    console.log('Migrated team:', t.name);
  }
}

// --- ROLEBINDINGS (merge by userId+roleCode+scopeType) ---
const srcRoleBindings = await src.db.collection('rolebindings').find({}).toArray();
const dstRoles = await dst.db.collection('roles').find({}).toArray();
const roleMap = Object.fromEntries(dstRoles.map(r => [r.code, r._id]));
for (const rb of srcRoleBindings) {
  const mappedUserId = new mongoose.Types.ObjectId(userIdMap[rb.userId.toString()] ?? rb.userId.toString());
  const existing = await dst.db.collection('rolebindings').findOne({ userId: mappedUserId, roleCode: rb.roleCode, scopeType: rb.scopeType });
  if (existing) {
    console.log('RoleBinding exists:', rb.roleCode);
  } else {
    const doc = remapDoc(rb);
    doc.userId = mappedUserId;
    if (doc.grantedBy) doc.grantedBy = new mongoose.Types.ObjectId(userIdMap[doc.grantedBy.toString()] ?? doc.grantedBy.toString());
    if (roleMap[rb.roleCode]) doc.roleId = roleMap[rb.roleCode];
    await dst.db.collection('rolebindings').insertOne(doc);
    console.log('Migrated RoleBinding:', rb.roleCode);
  }
}

// --- TIMESHEETS ---
const srcTimesheets = await src.db.collection('timesheets').find({}).toArray();
for (const t of srcTimesheets) {
  const mappedUserId = new mongoose.Types.ObjectId(userIdMap[t.userId.toString()] ?? t.userId.toString());
  const existing = await dst.db.collection('timesheets').findOne({ userId: mappedUserId, weekStart: t.weekStart });
  if (!existing) {
    const doc = remapDoc(t);
    doc.userId = mappedUserId;
    await dst.db.collection('timesheets').insertOne(doc);
    console.log('Migrated timesheet');
  }
}

await src.close();
await dst.close();
console.log('\nMigration complete!');
