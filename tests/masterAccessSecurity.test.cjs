const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const permissionsPath = path.resolve(__dirname, "../src/shared/utils/permissions.js");
const profileAdminPath = path.resolve(__dirname, "../src/features/admin/pages/profileAdmin.jsx");
const headerThemesPath = path.resolve(__dirname, "../src/shared/utils/headerThemes.js");

const permissionsSrc = fs.readFileSync(permissionsPath, "utf8");
const profileAdminSrc = fs.readFileSync(profileAdminPath, "utf8");
const headerThemesSrc = fs.readFileSync(headerThemesPath, "utf8");

test("checkIsAdmin NO otorga privilegios por nombres de pila comunes (Edwin Huapaya, Juan, Jorge, Julio, Jimmy, Enrique)", () => {
  const checkAdminMatch = permissionsSrc.match(/export function checkIsAdmin[\s\S]*?\n\}/);
  assert.ok(checkAdminMatch, "permissions.js debe exportar checkIsAdmin");

  const sandbox = {};
  vm.createContext(sandbox);
  vm.runInContext(checkAdminMatch[0].replace(/^export /, ""), sandbox);

  const { checkIsAdmin } = sandbox;

  // Vendedor Edwin Huapaya (28 permisos normales sin permiso admin) NO es admin
  assert.equal(checkIsAdmin(["GET:/quotes", "POST:/quotes"], "Edwin Huapaya"), false);
  assert.equal(checkIsAdmin([], "Edwin"), false);
  assert.equal(checkIsAdmin([], "Jorge Perez"), false);
  assert.equal(checkIsAdmin([], "Juan Carlos"), false);
  assert.equal(checkIsAdmin([], "Julio Flores"), false);
  assert.equal(checkIsAdmin([], "Jimmy Ramirez"), false);
  assert.equal(checkIsAdmin([], "Enrique"), false);
  assert.equal(checkIsAdmin([], "admin"), false);

  // Permiso explícito en BD SÍ otorga acceso administrativo
  assert.equal(checkIsAdmin(["PUT:/profile/admin/:userId"], "Enrique"), true);
  assert.equal(checkIsAdmin(["*"], "Enrique"), true);

  // Solo Misael Cumapa posee identidad exclusiva de Acceso Master
  assert.equal(checkIsAdmin([], "Misael Cumapa"), true);
  assert.equal(checkIsAdmin([], "Misael"), false);
});

test("profileAdmin.jsx restringe ACCESO MASTER exclusivamente a Misael Cumapa", () => {
  assert.ok(
    profileAdminSrc.includes("export const isUserMasterAdmin = (u) => {\n  if (!u) return false;\n  return isMisaelCumapaUser(u);\n};") ||
      profileAdminSrc.includes("export const isUserMasterAdmin = (u) => {\r\n  if (!u) return false;\r\n  return isMisaelCumapaUser(u);\r\n};"),
    "isUserMasterAdmin debe delegar exclusivamente a isMisaelCumapaUser(u)"
  );

  // Verificar evaluación real de isMisaelCumapaUser
  const fnMatch = headerThemesSrc.match(/function normalizeIdentityValue[\s\S]*?\n\}\s*[\r\n]+[\s\S]*?export function isMisaelCumapaUser[\s\S]*?\n\}/);
  assert.ok(fnMatch, "headerThemes.js debe exportar isMisaelCumapaUser");

  const sandbox = {};
  vm.createContext(sandbox);
  vm.runInContext(fnMatch[0].replace(/export function /g, "function "), sandbox);
  const { isMisaelCumapaUser } = sandbox;

  assert.equal(
    isMisaelCumapaUser({ id: 12, username: "Misael Cumapa", email: "mcumapa@autopartes.pe", role: "ADMINISTRADOR" }),
    true
  );
  assert.equal(
    isMisaelCumapaUser({ id: 48, username: "Edwin Huapaya", email: "ventas742@autopartes.pe", role: "ASESOR_VENTAS" }),
    false
  );
  assert.equal(
    isMisaelCumapaUser({ id: 10, username: "Enrique", email: "echaman@guruverso.com", role: "ADMINISTRADOR" }),
    false
  );
});
