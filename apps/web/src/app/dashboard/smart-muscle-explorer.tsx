"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { DEFAULT_TIME_ZONE } from "@clieto-fit/shared/timezone";
import { readApiJson } from "@/lib/api-response";
import { apiUrl } from "@/lib/api-url";
import {
  exercises,
  muscleGroups,
  type BodyView,
  type Equipment,
  type Exercise,
  type MuscleId,
} from "@clieto-fit/shared/exercise-catalog";

type MemberExerciseContext = {
  fitnessGoals: string[];
  fitnessExperienceLevel: string | null;
  physicalLimitations: string | null;
};

type AssignedPlan = {
  id: string;
  title: string;
  details: string;
  updatedAt: string;
};

type GenderModel = "female" | "male";

const equipmentOptions: Array<Equipment | "All Equipment"> = [
  "All Equipment",
  "Dumbbells",
  "Barbells",
  "Machines",
  "Cable Machines",
  "Resistance Bands",
  "Bodyweight",
];

const regions: Record<BodyView, Partial<Record<MuscleId, string[]>>> = {
  front: {
    chest: [
      "M126 111 C117 101 99 100 88 109 C81 116 83 131 93 141 C103 150 117 149 126 140 Z",
      "M134 111 C143 101 161 100 172 109 C179 116 177 131 167 141 C157 150 143 149 134 140 Z",
    ],
    "front-deltoids": [
      "M89 100 C79 99 70 105 67 114 L72 135 C80 133 87 129 93 122 Z",
      "M171 100 C181 99 190 105 193 114 L188 135 C180 133 173 129 167 122 Z",
    ],
    biceps: [
      "M68 145 C77 141 85 146 86 158 L82 190 C80 199 73 202 67 197 L62 174 Z",
      "M192 145 C183 141 175 146 174 158 L178 190 C180 199 187 202 193 197 L198 174 Z",
    ],
    forearms: [
      "M62 199 C69 201 78 200 82 195 L79 229 L73 260 C71 267 63 267 60 261 L53 229 Z",
      "M198 199 C191 201 182 200 178 195 L181 229 L187 260 C189 267 197 267 200 261 L207 229 Z",
    ],
    abdominals: [
      "M112 149 Q130 153 148 149 L147 183 L113 183 Z",
      "M113 187 L147 187 L146 218 L114 218 Z",
      "M114 222 L146 222 L145 251 Q130 257 115 251 Z",
    ],
    obliques: [
      "M91 145 L109 151 L109 211 L99 224 L91 204 Z",
      "M169 145 L151 151 L151 211 L161 224 L169 204 Z",
    ],
    quadriceps: [
      "M91 274 Q106 267 125 273 L124 315 L120 363 Q108 376 94 362 L87 321 Z",
      "M169 274 Q154 267 135 273 L136 315 L140 363 Q152 376 166 362 L173 321 Z",
    ],
    calves: [
      "M94 394 Q105 389 119 395 L116 424 L110 480 Q102 488 95 480 L91 430 Z",
      "M166 394 Q155 389 141 395 L144 424 L150 480 Q158 488 165 480 L169 430 Z",
    ],
  },
  back: {
    trapezius: [
      "M120 91 L140 91 Q146 112 163 120 L155 145 L130 157 L105 145 L97 120 Q114 112 120 91 Z",
    ],
    "rear-deltoids": [
      "M90 101 Q76 99 67 112 L72 135 Q82 136 94 126 Z",
      "M170 101 Q184 99 193 112 L188 135 Q178 136 166 126 Z",
    ],
    "latissimus-dorsi": [
      "M99 143 L125 154 L123 217 Q111 231 97 218 L91 177 Z",
      "M161 143 L135 154 L137 217 Q149 231 163 218 L169 177 Z",
    ],
    triceps: [
      "M69 145 Q80 142 86 151 L81 187 Q78 198 68 198 L62 172 Z",
      "M191 145 Q180 142 174 151 L179 187 Q182 198 192 198 L198 172 Z",
    ],
    forearms: [
      "M62 199 Q71 203 81 195 L78 232 L72 261 Q69 268 62 263 L54 230 Z",
      "M198 199 Q189 203 179 195 L182 232 L188 261 Q191 268 198 263 L206 230 Z",
    ],
    "lower-back": [
      "M119 220 L141 220 L149 250 Q130 261 111 250 Z",
    ],
    glutes: [
      "M94 255 Q109 248 128 255 L127 285 Q111 298 96 284 Z",
      "M166 255 Q151 248 132 255 L133 285 Q149 298 164 284 Z",
    ],
    hamstrings: [
      "M92 291 Q107 288 124 294 L121 354 Q111 369 96 358 L88 322 Z",
      "M168 291 Q153 288 136 294 L139 354 Q149 369 164 358 L172 322 Z",
    ],
    calves: [
      "M94 394 Q105 389 119 395 L116 424 L110 480 Q102 488 95 480 L91 430 Z",
      "M166 394 Q155 389 141 395 L144 424 L150 480 Q158 488 165 480 L169 430 Z",
    ],
  },
};

const muscleColor: Record<MuscleId, string> = {
  chest: "#e8a48c",
  "front-deltoids": "#d99983",
  biceps: "#e4bd83",
  forearms: "#e5aa89",
  abdominals: "#e4b7a3",
  obliques: "#c4b491",
  quadriceps: "#c4a4b2",
  calves: "#d99472",
  trapezius: "#d7a47f",
  "rear-deltoids": "#d99983",
  "latissimus-dorsi": "#c9825f",
  triceps: "#dbb28a",
  "lower-back": "#d4a998",
  glutes: "#c4a4b2",
  hamstrings: "#c1ad8e",
};

function AnatomyFigure({
  view,
  gender,
  selected,
  hovered,
  onSelect,
  onHover,
}: {
  view: BodyView;
  gender: GenderModel;
  selected: MuscleId;
  hovered: MuscleId | null;
  onSelect: (id: MuscleId) => void;
  onHover: (id: MuscleId | null) => void;
}) {
  const body = view === "front"
    ? gender === "male"
      ? "M130 78 C109 78 92 84 78 96 L66 129 L84 146 L97 132 L98 242 Q89 257 82 267 L91 282 L169 282 L178 267 Q171 257 162 242 L163 132 L176 146 L194 129 L182 96 C168 84 151 78 130 78 Z"
      : "M130 78 C111 78 99 86 86 96 L70 126 L86 145 L100 132 L103 235 Q94 253 83 268 L94 285 L166 285 L177 268 Q166 253 157 235 L160 132 L174 145 L190 126 L174 96 C161 86 149 78 130 78 Z"
    : gender === "male"
      ? "M130 78 C109 78 92 84 78 96 L66 129 L84 146 L97 132 L98 242 Q89 257 82 267 L91 282 L169 282 L178 267 Q171 257 162 242 L163 132 L176 146 L194 129 L182 96 C168 84 151 78 130 78 Z"
      : "M130 78 C111 78 99 86 86 96 L70 126 L86 145 L100 132 L103 235 Q94 253 83 268 L94 285 L166 285 L177 268 Q166 253 157 235 L160 132 L174 145 L190 126 L174 96 C161 86 149 78 130 78 Z";
  const activeGroups = useMemo(() => muscleGroups.filter((group) => group.view === view), [view]);

  return (
    <svg
      className={`anatomy-figure anatomy-${gender}`}
      viewBox="0 0 260 530"
      role="group"
      aria-label={`${gender === "male" ? "Male" : "Female"} ${view} anatomical muscle model`}
    >
      <ellipse className="anatomy-body-base" cx="130" cy="47" rx={gender === "male" ? 22 : 20} ry="29" />
      <path className="anatomy-body-base" d="M115 73 L115 92 L145 92 L145 73 Z" />
      <path className="anatomy-body-base" d={body} />
      <path className="anatomy-body-base" d="M80 99 C68 103 58 112 55 127 L44 183 Q42 198 51 203 Q60 205 65 193 L81 151 L98 132 Z M180 99 C192 103 202 112 205 127 L216 183 Q218 198 209 203 Q200 205 195 193 L179 151 L162 132 Z" />
      <path className="anatomy-body-base" d="M91 276 Q105 268 124 276 L120 370 Q117 388 114 405 L108 481 Q104 496 95 492 Q88 489 90 475 L91 411 Q87 389 84 369 Z M169 276 Q155 268 136 276 L140 370 Q143 388 146 405 L152 481 Q156 496 165 492 Q172 489 170 475 L169 411 Q173 389 176 369 Z" />
      <path className="anatomy-contour" d="M130 77 L130 254 M89 274 Q130 287 171 274 M129 291 L129 364 M95 393 Q130 402 165 393" />
      {activeGroups.flatMap((group) =>
        (regions[view][group.id] ?? []).map((path, index) => {
          const isSelected = selected === group.id;
          const isHovered = hovered === group.id;
          return (
            <path
              key={`${group.id}-${index}`}
              className={`muscle-region${isSelected ? " muscle-selected" : ""}${isHovered ? " muscle-hovered" : ""}`}
              d={path}
              fill={isSelected ? "#f97316" : isHovered ? "#efb05f" : muscleColor[group.id]}
              role="button"
              tabIndex={0}
              aria-label={`Select ${group.name}`}
              aria-pressed={isSelected}
              onClick={() => onSelect(group.id)}
              onMouseEnter={() => onHover(group.id)}
              onMouseLeave={() => onHover(null)}
              onFocus={() => onHover(group.id)}
              onBlur={() => onHover(null)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  onSelect(group.id);
                }
              }}
            >
              <title>{group.name}</title>
            </path>
          );
        }),
      )}
    </svg>
  );
}

export default function SmartMuscleExplorer({
  memberContext,
  timeZone = DEFAULT_TIME_ZONE,
}: {
  memberContext: MemberExerciseContext | null;
  timeZone?: string;
}) {
  const [gender, setGender] = useState<GenderModel>("female");
  const [view, setView] = useState<BodyView>("front");
  const [selectedId, setSelectedId] = useState<MuscleId>("chest");
  const [hoveredId, setHoveredId] = useState<MuscleId | null>(null);
  const [equipment, setEquipment] = useState<Equipment | "All Equipment">("All Equipment");
  const [selectedExercise, setSelectedExercise] = useState<Exercise | null>(null);
  const [assignedPlans, setAssignedPlans] = useState<AssignedPlan[]>([]);
  const [plansLoading, setPlansLoading] = useState(true);
  const [plansError, setPlansError] = useState("");
  const dialogRef = useRef<HTMLDivElement>(null);

  const activeGroups = muscleGroups.filter((group) => group.view === view);
  const selectedMuscle = activeGroups.find((group) => group.id === selectedId) ?? activeGroups[0];
  const hoverMuscle = muscleGroups.find((group) => group.id === hoveredId);
  const visibleExercises = exercises.filter((item) => {
    const targetsMuscle = item.primary === selectedMuscle.id || item.secondary.includes(selectedMuscle.id);
    return targetsMuscle && (equipment === "All Equipment" || item.equipment === equipment);
  });

  useEffect(() => {
    let active = true;
    async function loadAssignedPlans() {
      setPlansLoading(true);
      setPlansError("");
      try {
        const response = await fetch(apiUrl("/api/records/training"), {
          cache: "no-store",
          credentials: "include",
        });
        const result = await readApiJson<{ records: AssignedPlan[]; error?: string }>(response);
        if (!response.ok) throw new Error(result.error ?? "Unable to load your trainer-assigned plans.");
        if (active) setAssignedPlans(result.records);
      } catch (error) {
        if (active) setPlansError(error instanceof Error ? error.message : "Unable to load your trainer-assigned plans.");
      } finally {
        if (active) setPlansLoading(false);
      }
    }
    void loadAssignedPlans();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!selectedExercise) return;
    dialogRef.current?.focus();
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSelectedExercise(null);
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [selectedExercise]);

  return (
    <div className="smart-explorer">
      <section className="explorer-toolbar section-card">
        <div>
          <span className="card-kicker">INTERACTIVE ANATOMY</span>
          <p>Choose a model and view, then select a highlighted muscle.</p>
        </div>
        <div className="explorer-switches">
          <div className="explorer-toggle" role="group" aria-label="Choose anatomy model">
            {(["female", "male"] as const).map((option) => (
              <button
                type="button"
                key={option}
                aria-pressed={gender === option}
                className={gender === option ? "explorer-toggle-active" : ""}
                onClick={() => setGender(option)}
              >
                {option === "female" ? "Female" : "Male"}
              </button>
            ))}
          </div>
          <div className="explorer-toggle" role="group" aria-label="Choose body view">
            {(["front", "back"] as const).map((option) => (
              <button
                type="button"
                key={option}
                aria-pressed={view === option}
                className={view === option ? "explorer-toggle-active" : ""}
                onClick={() => setView(option)}
              >
                {option === "front" ? "Front View" : "Back View"}
              </button>
            ))}
          </div>
        </div>
      </section>

      <div className="explorer-layout">
        <section className="anatomy-card section-card" aria-label="Interactive muscle model">
          <div className="anatomy-card-heading">
            <div>
              <span className="card-kicker">{gender.toUpperCase()} MODEL · {view.toUpperCase()} VIEW</span>
              <h2>{hoverMuscle?.name ?? selectedMuscle.name}</h2>
            </div>
            <span className="anatomy-hint">Hover or tap a muscle</span>
          </div>
          <div className="anatomy-stage">
            <AnatomyFigure
              view={view}
              gender={gender}
              selected={selectedMuscle.id}
              hovered={hoveredId}
              onSelect={setSelectedId}
              onHover={setHoveredId}
            />
          </div>
          <div className="muscle-summary" aria-live="polite">
            <span className="muscle-summary-dot" />
            <div>
              <strong>{selectedMuscle.name}</strong>
              <p>{selectedMuscle.description}</p>
            </div>
          </div>
          <div className="muscle-chip-list" aria-label={`${view} muscle groups`}>
            {activeGroups.map((group) => (
              <button
                type="button"
                key={group.id}
                className={group.id === selectedMuscle.id ? "muscle-chip muscle-chip-active" : "muscle-chip"}
                onMouseEnter={() => setHoveredId(group.id)}
                onMouseLeave={() => setHoveredId(null)}
                onFocus={() => setHoveredId(group.id)}
                onBlur={() => setHoveredId(null)}
                onClick={() => setSelectedId(group.id)}
                aria-pressed={group.id === selectedMuscle.id}
              >
                {group.name}
              </button>
            ))}
          </div>
        </section>

        <aside className="recommendations-column">
          <section className="section-card recommendation-card">
            <div className="panel-title-row explorer-panel-title">
              <div>
                <span className="card-kicker">GENERAL EXERCISE IDEAS</span>
                <h2>{selectedMuscle.name}</h2>
              </div>
              <span className="record-count">{visibleExercises.length} options</span>
            </div>
            <label className="equipment-filter">
              <span>Filter by equipment</span>
              <select
                value={equipment}
                onChange={(event) => {
                  const selectedEquipment = equipmentOptions.find((option) => option === event.target.value);
                  if (selectedEquipment) setEquipment(selectedEquipment);
                }}
              >
                {equipmentOptions.map((option) => <option key={option}>{option}</option>)}
              </select>
            </label>
            <div className="exercise-list">
              {visibleExercises.length ? visibleExercises.map((item) => (
                <button className="exercise-card" key={item.id} type="button" onClick={() => setSelectedExercise(item)}>
                  <span className="exercise-thumbnail" aria-hidden="true">
                    <span>CF</span>
                    <small>TECHNIQUE GUIDE</small>
                  </span>
                  <span className="exercise-card-copy">
                    <strong>{item.name}</strong>
                    <small>{item.equipment} · {item.difficulty}</small>
                    <span>{item.primary === selectedMuscle.id ? "Primary target" : "Secondary target"}</span>
                  </span>
                  <span className="exercise-card-arrow" aria-hidden="true">→</span>
                </button>
              )) : (
                <div className="explorer-empty">
                  <strong>No suggestions for this filter</strong>
                  <p>Try a different equipment type to see exercises for {selectedMuscle.name}.</p>
                </div>
              )}
            </div>
            <p className="exercise-disclaimer">General education only. These suggestions are not an individual prescription; follow your trainer’s guidance and stop if an exercise causes pain.</p>
          </section>

          <section className="section-card assigned-workouts-card">
            <div className="panel-title-row explorer-panel-title">
              <div>
                <span className="card-kicker">YOUR TRAINER’S PLAN</span>
                <h2>Assigned workouts</h2>
              </div>
              <span className="assigned-badge">Assigned</span>
            </div>
            {plansLoading ? (
              <p className="assigned-status" role="status">Loading your trainer-assigned plans…</p>
            ) : plansError ? (
              <p className="assigned-error" role="alert">{plansError}</p>
            ) : assignedPlans.length ? (
              <div className="assigned-plan-list">
                {assignedPlans.map((plan) => (
                  <article className="assigned-plan" key={plan.id}>
                    <div className="assigned-plan-heading"><strong>{plan.title}</strong><time>{new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeZone }).format(new Date(plan.updatedAt))}</time></div>
                    <p>{plan.details}</p>
                  </article>
                ))}
                <p className="assigned-plan-note">Your trainer’s plan is shown as assigned and is not changed by these general suggestions.</p>
              </div>
            ) : (
              <p className="assigned-status">No training plan has been assigned yet. Check with your trainer for your personal workout.</p>
            )}
          </section>

          <section className="member-context-card">
            <span className="card-kicker">YOUR PROFILE</span>
            <div className="member-context-items">
              <span><small>Experience</small><strong>{memberContext?.fitnessExperienceLevel || "Not set"}</strong></span>
              <span><small>Goals</small><strong>{memberContext?.fitnessGoals.length ? memberContext.fitnessGoals.join(", ") : "Not set"}</strong></span>
            </div>
            {memberContext?.physicalLimitations?.trim() && (
              <p className="limitations-note">Your profile notes physical limitations. Review these exercise ideas with your trainer before trying them.</p>
            )}
          </section>
        </aside>
      </div>

      {selectedExercise && (
        <div className="exercise-modal-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setSelectedExercise(null);
        }}>
          <div
            className="exercise-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="exercise-detail-title"
            tabIndex={-1}
            ref={dialogRef}
          >
            <button type="button" className="exercise-modal-close" onClick={() => setSelectedExercise(null)} aria-label="Close exercise details">×</button>
            <span className="card-kicker">EXERCISE DETAILS</span>
            <h2 id="exercise-detail-title">{selectedExercise.name}</h2>
            {selectedExercise.videoUrl ? (
              <div className="exercise-video-wrap">
                <video controls preload="metadata" src={selectedExercise.videoUrl}>Your browser does not support video playback.</video>
                <a className="button button-outline" href={selectedExercise.videoUrl} target="_blank" rel="noreferrer">Play Video</a>
              </div>
            ) : (
              <div className="exercise-video-placeholder" role="img" aria-label={`Demonstration video not yet available for ${selectedExercise.name}`}>
                <span aria-hidden="true">▶</span>
                <strong>Demonstration coming soon</strong>
                <small>No video is available for this exercise yet.</small>
              </div>
            )}
            <div className="exercise-facts">
              <span><small>Primary muscle</small><strong>{muscleName(selectedExercise.primary)}</strong></span>
              <span><small>Secondary muscles</small><strong>{selectedExercise.secondary.length ? selectedExercise.secondary.map(muscleName).join(", ") : "None listed"}</strong></span>
              <span><small>Equipment</small><strong>{selectedExercise.equipment}</strong></span>
              <span><small>Difficulty</small><strong>{selectedExercise.difficulty}</strong></span>
              <span><small>Suggested sets</small><strong>{selectedExercise.sets}</strong></span>
              <span><small>Suggested repetitions</small><strong>{selectedExercise.repetitions}</strong></span>
              <span><small>Rest</small><strong>{selectedExercise.rest}</strong></span>
            </div>
            <div className="exercise-instructions">
              <DetailSection title="How to do it" text={selectedExercise.instructions} />
              <DetailSection title="Posture cues" text={selectedExercise.posture} />
              <DetailSection title="Common mistakes" text={selectedExercise.mistakes} />
            </div>
            <p className="exercise-disclaimer">Suggested sets, repetitions, and rest are general examples, not a personalized prescription. Follow your trainer’s plan and any clinical guidance.</p>
          </div>
        </div>
      )}
    </div>
  );
}

function muscleName(id: MuscleId): string {
  return muscleGroups.find((group) => group.id === id)?.name ?? id;
}

function DetailSection({ title, text }: { title: string; text: string }) {
  return <section><h3>{title}</h3><p>{text}</p></section>;
}
