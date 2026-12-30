import { useEffect, useMemo, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { exercises, muscleGroups, type BodyView, type Equipment, type Exercise, type MuscleId } from "@clieto-fit/shared/exercise-catalog";
import { getMemberProfile, getRecords } from "./api";
import type { Section } from "./types";

const equipmentOptions: Array<Equipment | "All Equipment"> = [
  "All Equipment",
  "Dumbbells",
  "Barbells",
  "Machines",
  "Cable Machines",
  "Resistance Bands",
  "Bodyweight",
];

function Choice({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Text
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.choice, selected && styles.choiceSelected]}
    >
      {label}
    </Text>
  );
}

export default function MobileSmartMuscleExplorer({ token }: { token: string; section: Section }) {
  const [view, setView] = useState<BodyView>("front");
  const [selectedId, setSelectedId] = useState<MuscleId>("chest");
  const [equipment, setEquipment] = useState<Equipment | "All Equipment">("All Equipment");
  const [selectedExercise, setSelectedExercise] = useState<Exercise | null>(null);
  const [plans, setPlans] = useState<Array<{ id: string; title: string; details: string; updatedAt: string }>>([]);
  const [experience, setExperience] = useState("");
  const [goals, setGoals] = useState<string[]>([]);
  const [limitations, setLimitations] = useState("");
  const [error, setError] = useState("");

  const activeGroups = muscleGroups.filter((group) => group.view === view);
  const selectedMuscle = activeGroups.find((group) => group.id === selectedId) ?? activeGroups[0];
  const visibleExercises = useMemo(
    () => exercises.filter((item) =>
      (item.primary === selectedMuscle.id || item.secondary.includes(selectedMuscle.id)) &&
      (equipment === "All Equipment" || item.equipment === equipment),
    ),
    [equipment, selectedMuscle.id],
  );

  useEffect(() => {
    let active = true;
    Promise.all([getRecords(token, "training"), getMemberProfile(token)])
      .then(([training, memberProfile]) => {
        if (!active) return;
        setPlans(training.map((plan) => ({
          id: plan.id,
          title: plan.title ?? "Training plan",
          details: plan.details ?? "",
          updatedAt: plan.createdAt ?? "",
        })));
        setExperience(memberProfile.profile.fitnessExperienceLevel ?? "");
        setGoals(memberProfile.profile.fitnessGoals);
        setLimitations(memberProfile.profile.physicalLimitations ?? "");
        setError("");
      })
      .catch((caught: unknown) => {
        if (active) setError(caught instanceof Error ? caught.message : "Unable to load your training and profile information.");
      });
    return () => {
      active = false;
    };
  }, [token]);

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.card}>
        <Text style={styles.kicker}>INTERACTIVE ANATOMY</Text>
        <Text style={styles.heading}>Explore muscle groups</Text>
        <Text style={styles.detail}>Select a body view and muscle group to see general exercise ideas.</Text>
        <View style={styles.row}>
          <Choice label="Front view" selected={view === "front"} onPress={() => { setView("front"); setSelectedId("chest"); setSelectedExercise(null); }} />
          <Choice label="Back view" selected={view === "back"} onPress={() => { setView("back"); setSelectedId("trapezius"); setSelectedExercise(null); }} />
        </View>
        <View style={styles.chips}>
          {activeGroups.map((group) => (
            <Choice
              key={group.id}
              label={group.name}
              selected={group.id === selectedMuscle.id}
              onPress={() => { setSelectedId(group.id); setSelectedExercise(null); }}
            />
          ))}
        </View>
        <Text style={styles.subheading}>{selectedMuscle.name}</Text>
        <Text style={styles.detail}>{selectedMuscle.description}</Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.kicker}>GENERAL EXERCISE IDEAS</Text>
        <Text style={styles.subheading}>{selectedMuscle.name}</Text>
        <Text style={styles.label}>Equipment</Text>
        <View style={styles.chips}>
          {equipmentOptions.map((option) => (
            <Choice key={option} label={option} selected={equipment === option} onPress={() => setEquipment(option)} />
          ))}
        </View>
        {visibleExercises.length ? visibleExercises.map((exercise) => (
          <Text
            accessibilityRole="button"
            key={exercise.id}
            onPress={() => setSelectedExercise(selectedExercise?.id === exercise.id ? null : exercise)}
            style={[styles.exercise, selectedExercise?.id === exercise.id && styles.exerciseSelected]}
          >
            {exercise.name}{"\n"}
            <Text style={styles.detail}>{exercise.equipment} · {exercise.difficulty} · {exercise.primary === selectedMuscle.id ? "Primary target" : "Secondary target"}</Text>
          </Text>
        )) : <Text style={styles.detail}>No suggestions for this equipment selection.</Text>}
        {selectedExercise ? (
          <View style={styles.exerciseDetail}>
            <Text style={styles.subheading}>{selectedExercise.name} technique guide</Text>
            <Text style={styles.label}>How to perform</Text><Text style={styles.detail}>{selectedExercise.instructions}</Text>
            <Text style={styles.label}>Posture</Text><Text style={styles.detail}>{selectedExercise.posture}</Text>
            <Text style={styles.label}>Common mistakes</Text><Text style={styles.detail}>{selectedExercise.mistakes}</Text>
            <Text style={styles.detail}>{selectedExercise.sets} sets · {selectedExercise.repetitions} reps · Rest {selectedExercise.rest}</Text>
          </View>
        ) : null}
        <Text style={styles.disclaimer}>General education only, not an individual prescription. Follow your trainer’s guidance and stop if exercise causes pain.</Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.kicker}>YOUR TRAINER’S PLAN</Text>
        <Text style={styles.subheading}>Assigned workouts</Text>
        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
        {plans.length ? plans.map((plan) => (
          <View key={plan.id} style={styles.plan}>
            <Text style={styles.label}>{plan.title}</Text>
            {plan.details ? <Text style={styles.detail}>{plan.details}</Text> : null}
          </View>
        )) : <Text style={styles.detail}>No training plan has been assigned yet. Check with your trainer for your personal workout.</Text>}
        <Text style={styles.disclaimer}>Experience: {experience || "Not set"} · Goals: {goals.length ? goals.join(", ") : "Not set"}</Text>
        {limitations.trim() ? <Text style={styles.warning}>Your profile notes physical limitations. Review these suggestions with your trainer before trying them.</Text> : null}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { gap: 14, paddingBottom: 30 },
  card: { backgroundColor: "#151a20", borderColor: "#29313a", borderRadius: 16, borderWidth: 1, gap: 10, padding: 16 },
  kicker: { color: "#9ce9ad", fontSize: 11, fontWeight: "800", letterSpacing: 1 },
  heading: { color: "#f5f7fa", fontSize: 21, fontWeight: "800" },
  subheading: { color: "#f5f7fa", fontSize: 17, fontWeight: "700", marginTop: 4 },
  detail: { color: "#b1bac4", fontSize: 13, lineHeight: 19 },
  label: { color: "#dce2e8", fontSize: 13, fontWeight: "700", marginTop: 4 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  choice: { backgroundColor: "#20272f", borderColor: "#343e48", borderRadius: 999, borderWidth: 1, color: "#dce2e8", fontSize: 12, overflow: "hidden", paddingHorizontal: 11, paddingVertical: 8 },
  choiceSelected: { backgroundColor: "#233528", borderColor: "#79db92", color: "#c7f7d2" },
  exercise: { backgroundColor: "#10151b", borderColor: "#2d3640", borderRadius: 12, borderWidth: 1, color: "#f5f7fa", fontSize: 14, fontWeight: "700", lineHeight: 21, padding: 12 },
  exerciseSelected: { borderColor: "#79db92" },
  exerciseDetail: { borderTopColor: "#343e48", borderTopWidth: 1, gap: 6, paddingTop: 12 },
  disclaimer: { color: "#929aa5", fontSize: 12, lineHeight: 17 },
  plan: { borderTopColor: "#343e48", borderTopWidth: 1, gap: 6, paddingTop: 10 },
  warning: { backgroundColor: "#3a3020", borderRadius: 10, color: "#f4d79c", fontSize: 12, lineHeight: 18, padding: 10 },
  error: { color: "#ff9ba5", fontSize: 13 },
});
