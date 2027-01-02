import assert from "node:assert/strict";
import test from "node:test";
import {
  isManagedRoleMenu,
  parseDisabledRoleMenus,
  ROLE_MENUS,
  roleMenuKey,
} from "@clieto-fit/shared/role-menus";

test("disabled menus remain scoped to their assigned role", () => {
  const memberMenu = roleMenuKey("USER", "smart-explorer");
  assert.notEqual(memberMenu, roleMenuKey("ADMIN", "smart-explorer"));
  assert.equal(isManagedRoleMenu("USER", "smart-explorer"), true);
  assert.equal(isManagedRoleMenu("ADMIN", "smart-explorer"), false);
  assert.equal(isManagedRoleMenu("TRAINER", "members"), true);
  assert.equal(isManagedRoleMenu("ADMIN", "shift-management"), true);
  assert.equal(isManagedRoleMenu("TRAINER", "shift-management"), true);
  assert.equal(isManagedRoleMenu("ADMIN", "member-shift-management"), true);
  assert.equal(isManagedRoleMenu("TRAINER", "member-shift-management"), true);
  assert.equal(isManagedRoleMenu("TRAINER", "admin-profile"), true);
  assert.equal(ROLE_MENUS.TRAINER.find((item) => item.id === "admin-profile")?.label, "My profile");
  assert.equal(ROLE_MENUS.ADMIN.find((item) => item.id === "shift-management")?.label, "Assign Trainer");
  assert.deepEqual(parseDisabledRoleMenus(JSON.stringify([memberMenu])), [memberMenu]);
});

test("stored disabled menus must be valid role menu keys", () => {
  assert.deepEqual(parseDisabledRoleMenus(undefined), []);
  assert.throws(() => parseDisabledRoleMenus('["ADMIN:not-a-menu"]'));
  assert.throws(() => parseDisabledRoleMenus("{"));
});

test("removed member fee menu remains valid in existing settings", () => {
  assert.equal(isManagedRoleMenu("USER", "fees"), false);
  assert.deepEqual(parseDisabledRoleMenus('["USER:fees"]'), ["USER:fees"]);
});

test("removed Gym Admin payments menu remains valid in existing settings", () => {
  assert.equal(isManagedRoleMenu("ADMIN", "gym-payments"), false);
  assert.deepEqual(parseDisabledRoleMenus('["ADMIN:gym-payments"]'), ["ADMIN:gym-payments"]);
});
