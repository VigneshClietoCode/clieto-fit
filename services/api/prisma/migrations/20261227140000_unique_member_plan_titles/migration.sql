CREATE UNIQUE INDEX "TrainingPlan_member_title_normalized_key"
ON "TrainingPlan" ("gymId", "memberId", lower(btrim("title")));

CREATE UNIQUE INDEX "DietPlan_member_title_normalized_key"
ON "DietPlan" ("gymId", "memberId", lower(btrim("title")));
