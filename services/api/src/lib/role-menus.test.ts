import assert from "node:assert/strict";
import test from "node:test";
import {
  isManagedRoleMenu,
  parseDisabledRoleMenus,
  roleMenuKey,
} from "@clieto-fit/shared/role-menus";

test("disabled menus remain scoped to their assigned role", () => {
  const memberMenu = roleMenuKey("USER", "smart-explorer");
  assert.notEqual(memberMenu, roleMenuKey("ADMIN", "smart-explorer"));
  assert.equal(isManagedRoleMenu("USER", "smart-explorer"), true);
  assert.equal(isManagedRoleMenu("ADMIN", "smart-explorer"), false);
  assert.equal(isManagedRoleMenu("TRAINER", "members"), true);
  assert.deepEqual(parseDisabledRoleMenus(JSON.stringify([memberMenu])), [memberMenu]);
});

test("stored disabled menus must be valid role menu keys", () => {
  assert.deepEqual(parseDisabledRoleMenus(undefined), []);
  assert.throws(() => parseDisabledRoleMenus('["ADMIN:not-a-menu"]'));
  assert.throws(() => parseDisabledRoleMenus("{"));
});
