export type MuscleId =
  | "chest"
  | "front-deltoids"
  | "biceps"
  | "forearms"
  | "abdominals"
  | "obliques"
  | "quadriceps"
  | "calves"
  | "trapezius"
  | "rear-deltoids"
  | "latissimus-dorsi"
  | "triceps"
  | "lower-back"
  | "glutes"
  | "hamstrings";

export type BodyView = "front" | "back";

export type Equipment =
  | "Dumbbells"
  | "Barbells"
  | "Machines"
  | "Cable Machines"
  | "Resistance Bands"
  | "Bodyweight";

export type MuscleGroup = {
  id: MuscleId;
  name: string;
  view: BodyView;
  description: string;
};

export type Exercise = {
  id: string;
  name: string;
  primary: MuscleId;
  secondary: MuscleId[];
  equipment: Equipment;
  difficulty: "Beginner" | "Intermediate" | "Advanced";
  instructions: string;
  posture: string;
  mistakes: string;
  sets: string;
  repetitions: string;
  rest: string;
  videoUrl: string | null;
};

export const muscleGroups: MuscleGroup[] = [
  { id: "chest", name: "Chest", view: "front", description: "The pectoral muscles help bring the arms across the body and support pressing movements." },
  { id: "front-deltoids", name: "Front Deltoids", view: "front", description: "The front portion of the shoulders assists with lifting the arms forward and overhead." },
  { id: "biceps", name: "Biceps", view: "front", description: "The biceps bend the elbow and help rotate the forearm." },
  { id: "forearms", name: "Forearms", view: "front", description: "Forearm muscles contribute to grip, wrist movement, and control of the hands." },
  { id: "abdominals", name: "Abdominals", view: "front", description: "The abdominal muscles help brace the trunk and control spinal movement." },
  { id: "obliques", name: "Obliques", view: "front", description: "The obliques assist with trunk rotation, side bending, and bracing." },
  { id: "quadriceps", name: "Quadriceps", view: "front", description: "The quadriceps at the front of the thighs straighten the knee and support leg movements." },
  { id: "calves", name: "Calves", view: "front", description: "The calf muscles help point the foot and contribute to walking and jumping." },
  { id: "trapezius", name: "Trapezius", view: "back", description: "The trapezius supports shoulder-blade movement and helps stabilize the neck and shoulders." },
  { id: "rear-deltoids", name: "Rear Deltoids", view: "back", description: "The rear shoulders assist with moving the arms backward and stabilizing the shoulder." },
  { id: "latissimus-dorsi", name: "Latissimus Dorsi", view: "back", description: "The lats help draw the arms down and toward the torso during pulling movements." },
  { id: "triceps", name: "Triceps", view: "back", description: "The triceps straighten the elbow and assist with pressing movements." },
  { id: "lower-back", name: "Lower Back", view: "back", description: "The muscles around the lower back help extend and stabilize the trunk." },
  { id: "glutes", name: "Glutes", view: "back", description: "The gluteal muscles help extend and stabilize the hips." },
  { id: "hamstrings", name: "Hamstrings", view: "back", description: "The hamstrings bend the knee and help extend the hip." },
];

const exercise = (
  id: string,
  name: string,
  primary: MuscleId,
  secondary: MuscleId[],
  equipment: Equipment,
  difficulty: Exercise["difficulty"],
  instructions: string,
  posture: string,
  mistakes: string,
): Exercise => ({
  id,
  name,
  primary,
  secondary,
  equipment,
  difficulty,
  instructions,
  posture,
  mistakes,
  sets: "3",
  repetitions: "8–12",
  rest: "60–90 seconds",
  videoUrl: null,
});

export const exercises: Exercise[] = [
  exercise("bench-press", "Bench Press", "chest", ["triceps", "front-deltoids"], "Barbells", "Intermediate", "Lower the bar under control to the mid-chest, then press it up without bouncing.", "Keep feet planted, shoulder blades gently retracted, and wrists stacked over elbows.", "Avoid bouncing the bar or letting the shoulders roll forward."),
  exercise("incline-dumbbell-press", "Incline Dumbbell Press", "chest", ["triceps", "front-deltoids"], "Dumbbells", "Intermediate", "Press the dumbbells upward from beside the upper chest, then lower slowly.", "Keep the bench at a modest incline and elbows slightly below shoulder height.", "Avoid an excessively steep bench angle or locking the elbows forcefully."),
  exercise("decline-bench-press", "Decline Bench Press", "chest", ["triceps"], "Barbells", "Advanced", "Lower the bar toward the lower chest and press back to the start with control.", "Secure the legs, keep the upper back supported, and maintain a steady wrist position.", "Avoid an uncontrolled descent or lifting the hips from the bench."),
  exercise("dumbbell-fly", "Dumbbell Fly", "chest", ["front-deltoids"], "Dumbbells", "Intermediate", "With a soft bend in the elbows, open the arms until a comfortable chest stretch, then bring them together.", "Keep the shoulder blades supported and use a light, manageable range.", "Avoid dropping the arms too low or turning the movement into a press."),
  exercise("push-ups", "Push-ups", "chest", ["triceps", "abdominals", "front-deltoids"], "Bodyweight", "Beginner", "Lower the chest between the hands, then press the floor away to return.", "Keep the head, trunk, and hips aligned and hands just wider than shoulder width.", "Avoid sagging the hips or flaring the elbows straight out."),
  exercise("cable-crossover", "Cable Crossover", "chest", ["front-deltoids"], "Cable Machines", "Intermediate", "Bring the handles together in front of the chest, then return slowly until the chest feels gently stretched.", "Use a staggered stance, soft elbows, and a steady torso.", "Avoid swinging the torso or letting the shoulders shrug."),
  exercise("lat-pulldown", "Lat Pulldown", "latissimus-dorsi", ["biceps", "forearms"], "Machines", "Beginner", "Pull the bar toward the upper chest, then extend the arms under control.", "Sit tall, brace lightly, and keep the elbows traveling down toward the sides.", "Avoid pulling behind the neck or leaning far back."),
  exercise("seated-cable-row", "Seated Cable Row", "latissimus-dorsi", ["rear-deltoids", "biceps", "forearms"], "Cable Machines", "Beginner", "Pull the handle toward the lower ribs and return slowly until the arms are extended.", "Keep the torso upright and shoulders relaxed as the shoulder blades move.", "Avoid rocking back and forth or rounding the lower back."),
  exercise("pull-ups", "Pull-ups", "latissimus-dorsi", ["biceps", "forearms"], "Bodyweight", "Advanced", "Pull until the chin approaches bar height, then lower with control.", "Start from a stable hang and keep the ribs gently braced.", "Avoid kicking or dropping rapidly from the top."),
  exercise("bent-over-row", "Bent-over Barbell Row", "latissimus-dorsi", ["trapezius", "rear-deltoids", "biceps", "lower-back"], "Barbells", "Intermediate", "Hinge at the hips and row the bar toward the lower ribs, then lower it steadily.", "Keep a neutral spine, soft knees, and the bar close to the body.", "Avoid rounding the back or jerking the bar with the hips."),
  exercise("single-arm-row", "Single-arm Dumbbell Row", "latissimus-dorsi", ["rear-deltoids", "biceps", "forearms"], "Dumbbells", "Beginner", "Pull the dumbbell toward the hip and lower it until the arm is long.", "Support yourself on a bench and keep the torso square to the floor.", "Avoid twisting the trunk or shrugging the shoulder."),
  exercise("shoulder-press", "Shoulder Press", "front-deltoids", ["triceps", "trapezius"], "Dumbbells", "Intermediate", "Press the weights overhead within a comfortable range, then lower them with control.", "Brace the abdomen and keep the ribs stacked over the pelvis.", "Avoid arching the lower back or forcing a painful range."),
  exercise("lateral-raise", "Dumbbell Lateral Raise", "front-deltoids", ["trapezius"], "Dumbbells", "Beginner", "Lift the weights out to the sides to a comfortable height, then lower slowly.", "Keep a soft elbow bend and lead with the elbows rather than the hands.", "Avoid swinging or shrugging the weights upward."),
  exercise("front-raise", "Front Raise", "front-deltoids", ["chest"], "Dumbbells", "Beginner", "Raise the weights in front to shoulder height or a comfortable range, then lower slowly.", "Stand tall with a braced trunk and relaxed shoulders.", "Avoid leaning back or lifting beyond a comfortable range."),
  exercise("reverse-fly", "Reverse Fly", "rear-deltoids", ["trapezius", "latissimus-dorsi"], "Dumbbells", "Beginner", "With a hip hinge, open the arms outward and lower them under control.", "Maintain a neutral spine and a slight bend in the elbows.", "Avoid rounding the back or using momentum."),
  exercise("face-pull", "Face Pull", "rear-deltoids", ["trapezius", "biceps"], "Cable Machines", "Beginner", "Pull the rope toward the face, separating the hands, then extend slowly.", "Keep elbows lifted comfortably and shoulders away from the ears.", "Avoid leaning back or pulling with a jerking motion."),
  exercise("band-pull-apart", "Resistance Band Pull-apart", "rear-deltoids", ["trapezius"], "Resistance Bands", "Beginner", "Hold the band in front of the chest and pull the hands apart, then return slowly.", "Keep the ribs down, wrists straight, and shoulders relaxed.", "Avoid shrugging or allowing the band to snap back."),
  exercise("barbell-curl", "Barbell Curl", "biceps", ["forearms"], "Barbells", "Beginner", "Bend the elbows to curl the bar upward, then lower it slowly.", "Keep elbows near the sides and wrists straight.", "Avoid swinging the torso or letting wrists bend backward."),
  exercise("dumbbell-curl", "Dumbbell Curl", "biceps", ["forearms"], "Dumbbells", "Beginner", "Curl the dumbbells toward the shoulders and lower them with control.", "Stand or sit tall with elbows close to the torso.", "Avoid using momentum or moving the elbows far forward."),
  exercise("hammer-curl", "Hammer Curl", "biceps", ["forearms"], "Dumbbells", "Beginner", "Curl with palms facing inward, then lower slowly while keeping the grip neutral.", "Keep the wrists aligned with the forearms.", "Avoid rocking the body or bending the wrists."),
  exercise("preacher-curl", "Preacher Curl", "biceps", ["forearms"], "Barbells", "Intermediate", "Curl the weight without lifting the upper arms from the pad, then lower under control.", "Set the pad so the upper arms are supported and avoid locking the elbows.", "Avoid bouncing out of the bottom or overstretching the elbow."),
  exercise("triceps-pushdown", "Triceps Pushdown", "triceps", ["forearms"], "Cable Machines", "Beginner", "Press the handle down by straightening the elbows, then return slowly.", "Keep elbows close to the sides and shoulders relaxed.", "Avoid leaning bodyweight onto the handle or moving the elbows."),
  exercise("overhead-triceps-extension", "Overhead Triceps Extension", "triceps", ["front-deltoids"], "Dumbbells", "Intermediate", "Lower the weight behind the head by bending the elbows, then extend smoothly.", "Keep ribs stacked and upper arms in a comfortable position.", "Avoid flaring the ribs or forcing the elbows into discomfort."),
  exercise("close-grip-bench-press", "Close-grip Bench Press", "triceps", ["chest", "front-deltoids"], "Barbells", "Intermediate", "Lower the bar toward the lower chest and press up while keeping elbows near the body.", "Use a comfortable hand spacing and stable shoulder-blade position.", "Avoid an excessively narrow grip or bouncing the bar."),
  exercise("triceps-kickback", "Triceps Kickback", "triceps", [], "Dumbbells", "Beginner", "With the upper arm held still, straighten the elbow and return the weight slowly.", "Hinge with a neutral spine and keep the upper arm close to the torso.", "Avoid swinging the upper arm or twisting the trunk."),
  exercise("wrist-curl", "Wrist Curl", "forearms", ["biceps"], "Dumbbells", "Beginner", "With forearms supported, curl the wrists upward and lower through a comfortable range.", "Keep forearms still and grip light enough to control the motion.", "Avoid lifting the elbows or forcing the wrist range."),
  exercise("reverse-wrist-curl", "Reverse Wrist Curl", "forearms", [], "Dumbbells", "Beginner", "With palms facing down and forearms supported, raise the backs of the hands.", "Move only at the wrists and use a light load.", "Avoid swinging or using a weight that changes the motion."),
  exercise("farmers-walk", "Farmer's Walk", "forearms", ["trapezius", "abdominals"], "Dumbbells", "Intermediate", "Walk a short, controlled distance while carrying weights at your sides.", "Stand tall, keep shoulders level, and take steady steps.", "Avoid leaning to one side or carrying more than you can control."),
  exercise("crunches", "Crunches", "abdominals", ["obliques"], "Bodyweight", "Beginner", "Curl the shoulders gently off the floor, then lower without pulling on the neck.", "Keep the lower back comfortable and eyes toward the ceiling.", "Avoid yanking the head or using momentum."),
  exercise("plank", "Plank", "abdominals", ["obliques", "glutes"], "Bodyweight", "Beginner", "Hold a straight-body position on the forearms or hands while breathing steadily.", "Keep elbows under shoulders and brace the trunk without holding your breath.", "Avoid letting the hips sag or rise excessively."),
  exercise("hanging-leg-raises", "Hanging Leg Raises", "abdominals", ["forearms"], "Bodyweight", "Advanced", "Raise bent or straight legs in a controlled manner, then lower without swinging.", "Use a secure grip and keep the trunk steady.", "Avoid swinging or forcing a range that strains the back."),
  exercise("russian-twists", "Russian Twists", "obliques", ["abdominals"], "Bodyweight", "Intermediate", "Rotate the ribcage gently from side to side while keeping the movement controlled.", "Sit tall with feet supported if needed and rotate through the trunk.", "Avoid rounding the back or rushing the rotation."),
  exercise("cable-crunch", "Cable Crunch", "abdominals", ["obliques"], "Cable Machines", "Intermediate", "Curl the ribs toward the pelvis against light cable resistance, then return slowly.", "Keep hips steady and move through the trunk rather than pulling with the arms.", "Avoid hinging at the hips or pulling the rope with the hands."),
  exercise("squats", "Squats", "quadriceps", ["glutes", "hamstrings", "abdominals"], "Barbells", "Intermediate", "Sit between the hips to a comfortable depth, then stand by pressing through the feet.", "Keep the whole foot grounded, knees tracking with toes, and trunk braced.", "Avoid collapsing the knees inward or losing a steady back position."),
  exercise("leg-press", "Leg Press", "quadriceps", ["glutes", "hamstrings"], "Machines", "Beginner", "Lower the platform under control, then press away without locking the knees.", "Keep hips and back supported and use a comfortable depth.", "Avoid letting the lower back round or knees collapse inward."),
  exercise("leg-extension", "Leg Extension", "quadriceps", [], "Machines", "Beginner", "Straighten the knees smoothly and lower the pad slowly.", "Align the machine pivot with the knee and keep the back supported.", "Avoid kicking the weight or snapping the knees straight."),
  exercise("walking-lunges", "Walking Lunges", "quadriceps", ["glutes", "hamstrings"], "Bodyweight", "Intermediate", "Step forward, lower under control, then push through the front foot to continue.", "Keep the torso upright and front knee tracking in line with the foot.", "Avoid taking an unstable stride or letting the knee cave inward."),
  exercise("romanian-deadlift", "Romanian Deadlift", "hamstrings", ["glutes", "lower-back"], "Barbells", "Intermediate", "Push the hips back while lowering the weight along the legs, then stand by extending the hips.", "Keep a soft knee bend, neutral spine, and weight close to the body.", "Avoid rounding the back or lowering farther than mobility allows."),
  exercise("leg-curl", "Leg Curl", "hamstrings", [], "Machines", "Beginner", "Bend the knees to bring the pad toward the body, then return slowly.", "Align the machine with the knee and keep hips supported.", "Avoid lifting the hips or allowing the weight stack to slam."),
  exercise("stiff-leg-deadlift", "Stiff-leg Deadlift", "hamstrings", ["glutes", "lower-back"], "Barbells", "Advanced", "Hinge at the hips to lower the bar along the legs, then return upright smoothly.", "Keep knees softly unlocked and maintain a neutral spine.", "Avoid locking the knees or rounding the back to reach lower."),
  exercise("hip-thrust", "Hip Thrust", "glutes", ["hamstrings", "abdominals"], "Barbells", "Intermediate", "Drive through the feet to raise the hips, pause briefly, then lower under control.", "Support the upper back, keep ribs down, and finish with hips extended.", "Avoid over-arching the lower back at the top."),
  exercise("glute-bridge", "Glute Bridge", "glutes", ["hamstrings", "abdominals"], "Bodyweight", "Beginner", "Press through the feet to lift the hips, then lower slowly.", "Keep knees bent and finish with a straight line from shoulders to knees.", "Avoid pushing through the lower back or flaring the ribs."),
  exercise("bulgarian-split-squat", "Bulgarian Split Squat", "glutes", ["quadriceps", "hamstrings"], "Dumbbells", "Advanced", "Lower into a split squat with the rear foot elevated, then press through the front foot.", "Use a stable stance and keep the front knee tracking with the toes.", "Avoid an unstable stance or forcing depth through discomfort."),
  exercise("standing-calf-raise", "Standing Calf Raise", "calves", [], "Machines", "Beginner", "Rise onto the balls of the feet, pause, and lower through a comfortable range.", "Use support for balance and keep ankles aligned.", "Avoid bouncing or rolling the ankles outward."),
  exercise("seated-calf-raise", "Seated Calf Raise", "calves", [], "Machines", "Beginner", "Lift the heels smoothly, pause, and lower the weight with control.", "Keep the balls of the feet supported and knees comfortably bent.", "Avoid bouncing at the bottom or using a painful range."),
  exercise("dumbbell-shrugs", "Dumbbell Shrugs", "trapezius", ["forearms"], "Dumbbells", "Beginner", "Raise the shoulders gently toward the ears, pause, then lower under control.", "Stand tall with arms relaxed and neck neutral.", "Avoid rolling the shoulders or jerking the weights."),
  exercise("barbell-shrugs", "Barbell Shrugs", "trapezius", ["forearms"], "Barbells", "Intermediate", "Elevate the shoulders vertically, then lower the bar slowly.", "Keep the bar close and arms straight without locking forcefully.", "Avoid rolling the shoulders or using momentum."),
  exercise("back-extension", "Back Extension", "lower-back", ["glutes", "hamstrings"], "Machines", "Beginner", "Hinge forward slightly and return until the trunk aligns with the legs.", "Adjust the pad below the hips and move through a comfortable range.", "Avoid hyperextending beyond a neutral position."),
  exercise("bird-dog", "Bird Dog", "lower-back", ["abdominals", "glutes"], "Bodyweight", "Beginner", "From hands and knees, extend the opposite arm and leg, pause, and return slowly.", "Keep hips level and brace gently as you reach.", "Avoid rotating the pelvis or arching the back."),
];
