import * as ImagePicker from "expo-image-picker";
import { useState } from "react";
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import {
  DOCTOR_CLEARANCE_STATUSES,
  FITNESS_GOALS,
  MEMBER_PROFILE_ONBOARDING_SECTIONS,
  PROFILE_SCREENING_STATUSES,
  isAdultDateOfBirth,
  type FitnessGoal,
  type MemberProfile,
  type MemberProfileOnboardingFields,
  type MemberProfileResponse,
} from "@clieto-fit/shared/member-profile";
import {
  apiUrl,
  deleteMemberProfilePhoto,
  requestMobileApi,
  submitMemberProfileOnboardingStep,
  updateMemberProfile,
  uploadMemberProfilePhoto,
} from "./api";

type TextFieldKey =
  | "lastName"
  | "bloodGroup"
  | "occupation"
  | "preferredLanguage"
  | "addressLine1"
  | "addressLine2"
  | "city"
  | "state"
  | "pinCode"
  | "country"
  | "emergencyContactName"
  | "emergencyRelationship"
  | "emergencyContactNumber"
  | "alternateContactNumber"
  | "existingMedicalConditions"
  | "previousInjuries"
  | "recentSurgeries"
  | "heartRelatedConditions"
  | "bloodPressureConditions"
  | "diabetes"
  | "breathingDifficulties"
  | "currentMedications"
  | "allergies"
  | "physicalLimitations"
  | "fitnessExperienceLevel"
  | "currentActivityLevel"
  | "previousGymExperience"
  | "preferredWorkoutTime"
  | "dietaryPreference";

type NumberFieldKey =
  | "heightCm"
  | "currentWeightKg"
  | "targetWeightKg"
  | "bodyFatPercentage"
  | "muscleMassKg"
  | "waistMeasurementCm";

type FieldSpec = { key: TextFieldKey; label: string; multiline?: boolean };
type SectionSpec = { title: string; fields: FieldSpec[] };

const profileSections: SectionSpec[] = [
  {
    title: "Personal information",
    fields: [
      { key: "lastName", label: "Last name" },
      { key: "bloodGroup", label: "Blood group" },
      { key: "occupation", label: "Occupation" },
      { key: "preferredLanguage", label: "Preferred language" },
    ],
  },
  {
    title: "Address information",
    fields: [
      { key: "addressLine1", label: "Address line 1" },
      { key: "addressLine2", label: "Address line 2" },
      { key: "city", label: "City" },
      { key: "state", label: "State" },
      { key: "pinCode", label: "PIN code" },
      { key: "country", label: "Country" },
    ],
  },
  {
    title: "Emergency contact",
    fields: [
      { key: "emergencyContactName", label: "Emergency contact name (recommended)" },
      { key: "emergencyRelationship", label: "Relationship (recommended)" },
      { key: "emergencyContactNumber", label: "Emergency contact number (recommended)" },
      { key: "alternateContactNumber", label: "Alternate contact number" },
    ],
  },
  {
    title: "Health and medical information",
    fields: [
      { key: "existingMedicalConditions", label: "Existing medical conditions (recommended)", multiline: true },
      { key: "previousInjuries", label: "Previous injuries (recommended)", multiline: true },
      { key: "recentSurgeries", label: "Recent surgeries (if relevant)", multiline: true },
      { key: "heartRelatedConditions", label: "Heart-related conditions (recommended)", multiline: true },
      { key: "bloodPressureConditions", label: "Blood pressure conditions (recommended)", multiline: true },
      { key: "diabetes", label: "Diabetes (recommended)", multiline: true },
      { key: "breathingDifficulties", label: "Asthma or breathing difficulties (recommended)", multiline: true },
      { key: "currentMedications", label: "Current medications (if relevant)", multiline: true },
      { key: "allergies", label: "Allergies", multiline: true },
      { key: "physicalLimitations", label: "Physical limitations (recommended)", multiline: true },
    ],
  },
  {
    title: "Fitness experience",
    fields: [
      { key: "fitnessExperienceLevel", label: "Fitness experience level" },
      { key: "currentActivityLevel", label: "Current activity level" },
      { key: "previousGymExperience", label: "Previous gym experience", multiline: true },
      { key: "preferredWorkoutTime", label: "Preferred workout time" },
      { key: "dietaryPreference", label: "Dietary preference" },
    ],
  },
];

const numberFields: { key: NumberFieldKey; label: string; max: number }[] = [
  { key: "heightCm", label: "Height (cm)", max: 300 },
  { key: "currentWeightKg", label: "Current weight (kg)", max: 1000 },
  { key: "targetWeightKg", label: "Target weight (kg)", max: 1000 },
  { key: "bodyFatPercentage", label: "Body fat percentage", max: 100 },
  { key: "muscleMassKg", label: "Muscle mass (kg)", max: 1000 },
  { key: "waistMeasurementCm", label: "Waist measurement (cm)", max: 500 },
];

const genderOptions = [
  { value: "MALE", label: "Male" },
  { value: "FEMALE", label: "Female" },
] as const;

const goalLabels: Record<FitnessGoal, string> = {
  WEIGHT_LOSS: "Weight loss",
  WEIGHT_GAIN: "Weight gain",
  MUSCLE_BUILDING: "Muscle building",
  STRENGTH_IMPROVEMENT: "Strength improvement",
  GENERAL_FITNESS: "General fitness",
  BODY_TONING: "Body toning",
  FLEXIBILITY_MOBILITY: "Flexibility and mobility",
  ENDURANCE_IMPROVEMENT: "Endurance improvement",
  SPORTS_PERFORMANCE: "Sports performance",
  STRESS_MANAGEMENT: "Stress management",
};

const clearanceLabels = {
  NOT_REQUIRED: "Not required",
  PENDING: "Pending",
  CLEARED: "Cleared",
} as const;

const screeningLabels = {
  NOT_COMPLETED: "Not completed",
  COMPLETED_NO_FOLLOW_UP: "Completed, no follow-up indicated",
  FOLLOW_UP_RECOMMENDED: "Completed, follow-up recommended",
} as const;

function onboardingFieldsForStep(
  step: number,
  profile: MemberProfile,
  mobileNumber: string,
): MemberProfileOnboardingFields {
  if (step === 0) {
    return {
      firstName: profile.firstName,
      lastName: profile.lastName,
      dateOfBirth: profile.dateOfBirth,
      gender: profile.gender,
      mobileNumber,
      bloodGroup: profile.bloodGroup,
      occupation: profile.occupation,
      preferredLanguage: profile.preferredLanguage,
    };
  }
  if (step === 1) {
    return {
      addressLine1: profile.addressLine1,
      addressLine2: profile.addressLine2,
      city: profile.city,
      state: profile.state,
      pinCode: profile.pinCode,
      country: profile.country,
    };
  }
  if (step === 2) {
    return {
      emergencyContactName: profile.emergencyContactName,
      emergencyRelationship: profile.emergencyRelationship,
      emergencyContactNumber: profile.emergencyContactNumber,
      alternateContactNumber: profile.alternateContactNumber,
    };
  }
  if (step === 3) {
    return {
      existingMedicalConditions: profile.existingMedicalConditions,
      previousInjuries: profile.previousInjuries,
      recentSurgeries: profile.recentSurgeries,
      heartRelatedConditions: profile.heartRelatedConditions,
      bloodPressureConditions: profile.bloodPressureConditions,
      diabetes: profile.diabetes,
      breathingDifficulties: profile.breathingDifficulties,
      currentMedications: profile.currentMedications,
      allergies: profile.allergies,
      physicalLimitations: profile.physicalLimitations,
      doctorClearanceStatus: profile.doctorClearanceStatus,
      screeningStatus: profile.screeningStatus,
    };
  }
  if (step === 4) {
    return {
      heightCm: profile.heightCm,
      currentWeightKg: profile.currentWeightKg,
      targetWeightKg: profile.targetWeightKg,
      bodyFatPercentage: profile.bodyFatPercentage,
      muscleMassKg: profile.muscleMassKg,
      waistMeasurementCm: profile.waistMeasurementCm,
      fitnessExperienceLevel: profile.fitnessExperienceLevel,
      currentActivityLevel: profile.currentActivityLevel,
      previousGymExperience: profile.previousGymExperience,
      preferredWorkoutTime: profile.preferredWorkoutTime,
      dietaryPreference: profile.dietaryPreference,
    };
  }
  return { fitnessGoals: profile.fitnessGoals };
}

export default function MemberProfileScreen({
  initialProfile,
  token,
  onSaved,
  onLogout,
}: {
  initialProfile: MemberProfileResponse;
  token: string;
  onSaved: (profile: MemberProfileResponse) => void;
  onLogout: () => Promise<void>;
}) {
  const [profile, setProfile] = useState(initialProfile.profile);
  const [mobileNumber, setMobileNumber] = useState(initialProfile.mobileNumber ?? "");
  const [onboardingStep, setOnboardingStep] = useState(initialProfile.onboardingStep);
  const [busy, setBusy] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [wizardError, setWizardError] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordError, setPasswordError] = useState("");
  const [passwordNotice, setPasswordNotice] = useState("");

  function updateTextField(key: TextFieldKey, value: string) {
    setProfile((current) => ({ ...current, [key]: value || null }));
  }

  async function saveProfile() {
    if (!profile.firstName.trim() || !profile.dateOfBirth || !mobileNumber.trim()) {
      setError("First name, date of birth, and mobile number are required.");
      return;
    }
    if (!isAdultDateOfBirth(profile.dateOfBirth, new Date())) {
      setError("Date of birth must be valid and indicate an age of at least 18 years.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const saved = await updateMemberProfile(token, {
        ...profile,
        firstName: profile.firstName.trim(),
      }, mobileNumber.trim());
      setProfile(saved.profile);
      setMobileNumber(saved.mobileNumber ?? "");
      onSaved(saved);
      setNotice(saved.profileComplete ? "Profile saved." : "Save the required fields to continue.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to update your profile.");
    } finally {
      setBusy(false);
    }
  }

  async function continueOnboarding(skip = false) {
    if (
      onboardingStep === 0 &&
      (!profile.firstName.trim() || !profile.dateOfBirth || !mobileNumber.trim())
    ) {
      const message = "First name, date of birth, and mobile number are required.";
      setWizardError(message);
      return;
    }
    if (onboardingStep === 0 && !isAdultDateOfBirth(profile.dateOfBirth ?? "", new Date())) {
      setWizardError("Date of birth must be valid and indicate an age of at least 18 years.");
      return;
    }
    setBusy(true);
    setWizardError("");
    try {
      const saved = await submitMemberProfileOnboardingStep(
        token,
        onboardingStep,
        skip ? {} : onboardingFieldsForStep(onboardingStep, profile, mobileNumber),
        skip,
      );
      setProfile(saved.profile);
      setMobileNumber(saved.mobileNumber ?? "");
      setOnboardingStep(saved.onboardingStep);
      onSaved(saved);
      setNotice(
        saved.onboardingComplete
          ? "Profile complete. Welcome to your member portal."
          : `${MEMBER_PROFILE_ONBOARDING_SECTIONS[saved.onboardingStep - 1]} saved.`,
      );
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "Unable to save this profile section.";
      setWizardError(message);
    } finally {
      setBusy(false);
    }
  }

  async function choosePhoto() {
    setPhotoBusy(true);
    setError("");
    setNotice("");
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        setError("Allow photo library access to choose a profile photo.");
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        quality: 0.85,
      });
      if (result.canceled || !result.assets[0]) return;
      const asset = result.assets[0];
      const uploaded = await uploadMemberProfilePhoto(
        token,
        asset.uri,
        asset.fileName ?? "profile-photo.jpg",
      );
      const updated = {
        ...initialProfile,
        profile: { ...profile, profilePhotoUrl: uploaded.profilePhotoUrl },
      };
      setProfile(updated.profile);
      onSaved(updated);
      setNotice(uploaded.warning ?? "Profile photo updated.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to upload your profile photo.");
    } finally {
      setPhotoBusy(false);
    }
  }

  async function removePhoto() {
    setPhotoBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await deleteMemberProfilePhoto(token);
      const updated = {
        ...initialProfile,
        profile: { ...profile, profilePhotoUrl: null },
      };
      setProfile(updated.profile);
      onSaved(updated);
      setNotice(result.warning ?? "Profile photo removed.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to remove your profile photo.");
    } finally {
      setPhotoBusy(false);
    }
  }

  async function changePassword() {
    setPasswordBusy(true);
    setPasswordError("");
    setPasswordNotice("");
    try {
      await requestMobileApi(token, "/api/account", {
        method: "PATCH",
        body: { currentPassword, newPassword },
      });
      setCurrentPassword("");
      setNewPassword("");
      setPasswordNotice("Password changed. Sign out and sign in again with your new password.");
    } catch (caught) {
      setPasswordError(caught instanceof Error ? caught.message : "Unable to update your password.");
    } finally {
      setPasswordBusy(false);
    }
  }

  const bmi = profile.heightCm && profile.currentWeightKg
    ? (profile.currentWeightKg / ((profile.heightCm / 100) ** 2)).toFixed(1)
    : null;

  function renderTextField(field: FieldSpec) {
    return (
      <View key={field.key} style={styles.field}>
        <Text style={styles.fieldLabel}>{field.label}</Text>
        <TextInput
          accessibilityLabel={field.label}
          maxLength={field.multiline ? 4000 : 200}
          multiline={field.multiline}
          onChangeText={(value) => updateTextField(field.key, value)}
          placeholder={field.label}
          placeholderTextColor="#87968B"
          style={[styles.input, field.multiline && styles.multilineInput]}
          textAlignVertical={field.multiline ? "top" : "center"}
          value={profile[field.key] ?? ""}
        />
      </View>
    );
  }

  const sectionContent = [
    <View key="personal" style={styles.profileCard}>
      <Text style={styles.profileSectionTitle}>Personal information</Text>
      <View style={styles.field}>
        <Text style={styles.fieldLabel}>Member ID</Text>
        <TextInput editable={false} style={[styles.input, styles.readOnlyInput]} value={profile.memberId} />
      </View>
      <View style={styles.field}>
        <Text style={styles.fieldLabel}>Email address</Text>
        <TextInput editable={false} keyboardType="email-address" style={[styles.input, styles.readOnlyInput]} value={initialProfile.email} />
      </View>
      <View style={styles.field}>
        <Text style={styles.fieldLabel}>First name · Required</Text>
        <TextInput
          accessibilityLabel="First name"
          autoCapitalize="words"
          maxLength={100}
          onChangeText={(firstName) => setProfile((current) => ({ ...current, firstName }))}
          placeholder="First name"
          placeholderTextColor="#87968B"
          style={styles.input}
          value={profile.firstName}
        />
      </View>
      {renderTextField(profileSections[0].fields[0])}
      <View style={styles.field}>
        <Text style={styles.fieldLabel}>Date of birth · Required, age 18 or older (YYYY-MM-DD)</Text>
        <TextInput
          accessibilityLabel="Date of birth"
          keyboardType="numbers-and-punctuation"
          maxLength={10}
          onChangeText={(dateOfBirth) => setProfile((current) => ({ ...current, dateOfBirth: dateOfBirth || null }))}
          placeholder="YYYY-MM-DD"
          placeholderTextColor="#87968B"
          style={styles.input}
          value={profile.dateOfBirth ?? ""}
        />
      </View>
      <Text style={styles.fieldLabel}>Gender · Optional</Text>
      <View style={styles.choiceList}>
        {genderOptions.map((option) => (
          <Choice
            key={option.value}
            label={option.label}
            selected={profile.gender === option.value}
            onPress={() => setProfile((current) => ({ ...current, gender: current.gender === option.value ? null : option.value }))}
          />
        ))}
      </View>
      <View style={styles.field}>
        <Text style={styles.fieldLabel}>Mobile number · Required</Text>
        <TextInput
          accessibilityLabel="Mobile number"
          autoComplete="tel"
          keyboardType="phone-pad"
          maxLength={25}
          onChangeText={setMobileNumber}
          placeholder="+1 555 123 4567"
          placeholderTextColor="#87968B"
          style={styles.input}
          value={mobileNumber}
        />
      </View>
      {profileSections[0].fields.slice(1).map(renderTextField)}
      <View style={styles.field}>
        <Text style={styles.fieldLabel}>Profile photo · Optional</Text>
        {profile.profilePhotoUrl ? (
          <Image
            alt="Profile photo"
            accessibilityLabel="Profile photo"
            accessible
            source={{
              uri: apiUrl(profile.profilePhotoUrl),
              headers: { Authorization: `Bearer ${token}` },
            }}
            style={styles.profilePhoto}
          />
        ) : null}
        <Pressable
          accessibilityRole="button"
          disabled={photoBusy}
          onPress={() => void choosePhoto()}
          style={[styles.secondaryButton, photoBusy && styles.buttonDisabled]}
        >
          {photoBusy ? <ActivityIndicator color="#B9F36A" /> : <Text style={styles.secondaryButtonText}>Choose profile photo</Text>}
        </Pressable>
        {profile.profilePhotoUrl ? (
          <Pressable
            accessibilityRole="button"
            disabled={photoBusy}
            onPress={() => void removePhoto()}
            style={[styles.secondaryButton, photoBusy && styles.buttonDisabled]}
          >
            <Text style={styles.secondaryButtonText}>Remove photo</Text>
          </Pressable>
        ) : null}
        <Text style={styles.fieldHint}>PNG, JPEG, or WebP up to 2 MB.</Text>
      </View>
    </View>,
    ...profileSections.slice(1, 3).map((section) => (
      <View key={section.title} style={styles.profileCard}>
        <Text style={styles.profileSectionTitle}>{section.title}</Text>
        {section.fields.map(renderTextField)}
      </View>
    )),
    <View key="health" style={styles.profileCard}>
      <Text style={styles.profileSectionTitle}>Health and medical information</Text>
      <Text style={styles.privacyNote}>
        Sensitive and optional. Visible only to you and Gym Admins at your gym. Complete the official PAR-Q+ questionnaire with your gym or health professional; this portal records completion and follow-up status only.
      </Text>
      {profileSections[3].fields.map(renderTextField)}
      <Text style={styles.fieldLabel}>Doctor’s clearance</Text>
      <View style={styles.choiceList}>
        {DOCTOR_CLEARANCE_STATUSES.map((status) => (
          <Choice
            key={status}
            label={clearanceLabels[status]}
            selected={profile.doctorClearanceStatus === status}
            onPress={() => setProfile((current) => ({
              ...current,
              doctorClearanceStatus: current.doctorClearanceStatus === status ? null : status,
            }))}
          />
        ))}
      </View>
      <Text style={styles.fieldLabel}>Health screening questionnaire (PAR-Q+) · Recommended</Text>
      <View style={styles.choiceList}>
        {PROFILE_SCREENING_STATUSES.map((status) => (
          <Choice
            key={status}
            label={screeningLabels[status]}
            selected={profile.screeningStatus === status}
            onPress={() => setProfile((current) => ({ ...current, screeningStatus: status }))}
          />
        ))}
      </View>
    </View>,
    <View key="fitness" style={styles.profileCard}>
      <Text style={styles.profileSectionTitle}>Fitness profile</Text>
      {numberFields.map(({ key, label, max }) => (
        <View key={key} style={styles.field}>
          <Text style={styles.fieldLabel}>{label}</Text>
          <TextInput
            accessibilityLabel={label}
            keyboardType="decimal-pad"
            maxLength={8}
            onChangeText={(value) => {
              const number = value ? Number(value) : null;
              if (number === null || (Number.isFinite(number) && number <= max)) {
                setProfile((current) => ({ ...current, [key]: number }));
              }
            }}
            placeholder={label}
            placeholderTextColor="#87968B"
            style={styles.input}
            value={profile[key]?.toString() ?? ""}
          />
        </View>
      ))}
      <View style={styles.field}>
        <Text style={styles.fieldLabel}>BMI · Calculated</Text>
        <TextInput editable={false} style={[styles.input, styles.readOnlyInput]} value={bmi ?? "Enter height and current weight"} />
      </View>
      {profileSections[4].fields.map(renderTextField)}
    </View>,
    <View key="goals" style={styles.profileCard}>
      <Text style={styles.profileSectionTitle}>Fitness goals · Select all that apply</Text>
      <View style={styles.choiceList}>
        {FITNESS_GOALS.map((goal) => (
          <Choice
            key={goal}
            label={goalLabels[goal]}
            selected={profile.fitnessGoals.includes(goal)}
            onPress={() => setProfile((current) => ({
              ...current,
              fitnessGoals: current.fitnessGoals.includes(goal)
                ? current.fitnessGoals.filter((selected) => selected !== goal)
                : [...current.fitnessGoals, goal],
            }))}
          />
        ))}
      </View>
    </View>,
  ];

  if (!initialProfile.onboardingComplete) {
    const activeStep = Math.min(onboardingStep, MEMBER_PROFILE_ONBOARDING_SECTIONS.length - 1);
    return (
      <Modal
        animationType="slide"
        onRequestClose={() => setWizardError("Finish the six onboarding sections to continue.")}
        transparent
        visible
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.wizardModal}>
            <Text style={styles.wizardKicker}>MEMBER ONBOARDING · STEP {activeStep + 1} OF {MEMBER_PROFILE_ONBOARDING_SECTIONS.length}</Text>
            <View style={styles.wizardProgress}>
              <View style={[styles.wizardProgressFill, { width: `${((activeStep + 1) / MEMBER_PROFILE_ONBOARDING_SECTIONS.length) * 100}%` }]} />
            </View>
            <Text style={styles.profileIntro}>
              Optional sections can be skipped. Your progress is saved as you go.
            </Text>
            {wizardError ? <Text accessibilityRole="alert" style={styles.errorText}>{wizardError}</Text> : null}
            {error ? <Text accessibilityRole="alert" style={styles.errorText}>{error}</Text> : null}
            {notice ? <Text style={styles.successText}>{notice}</Text> : null}
            <ScrollView
              contentContainerStyle={styles.wizardContent}
              keyboardShouldPersistTaps="handled"
              style={styles.wizardScroll}
            >
              {sectionContent[activeStep]}
            </ScrollView>
            <View style={styles.wizardActions}>
              {activeStep > 0 ? (
                <Pressable
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={() => void continueOnboarding(true)}
                  style={[styles.secondaryButton, busy && styles.buttonDisabled]}
                >
                  <Text style={styles.secondaryButtonText}>Skip section</Text>
                </Pressable>
              ) : null}
              <Pressable
                accessibilityRole="button"
                disabled={busy || photoBusy}
                onPress={() => void continueOnboarding()}
                style={[styles.primaryButton, styles.wizardPrimaryButton, (busy || photoBusy) && styles.buttonDisabled]}
              >
                {busy ? (
                  <ActivityIndicator color="#0D1413" />
                ) : (
                  <Text style={styles.primaryButtonText}>
                    {activeStep === MEMBER_PROFILE_ONBOARDING_SECTIONS.length - 1
                      ? "Finish and open portal"
                      : "Save & continue"}
                  </Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    );
  }

  return (
    <View>
      <Text style={styles.profileTitle}>Your member profile</Text>
      <Text style={styles.profileIntro}>Update your account and fitness information at any time.</Text>
      {error ? <Text accessibilityRole="alert" style={styles.errorText}>{error}</Text> : null}
      {notice ? <Text style={styles.successText}>{notice}</Text> : null}
      {sectionContent}
      <View style={styles.profileCard}>
        <Text style={styles.profileSectionTitle}>Account security</Text>
        <View style={styles.field}>
          <Text style={styles.fieldLabel}>Current password</Text>
          <TextInput
            accessibilityLabel="Current password"
            autoCapitalize="none"
            onChangeText={setCurrentPassword}
            secureTextEntry
            style={styles.input}
            value={currentPassword}
          />
        </View>
        <View style={styles.field}>
          <Text style={styles.fieldLabel}>New password (12–128 characters)</Text>
          <TextInput
            accessibilityLabel="New password"
            autoCapitalize="none"
            maxLength={128}
            onChangeText={setNewPassword}
            secureTextEntry
            style={styles.input}
            value={newPassword}
          />
        </View>
        {passwordError ? <Text accessibilityRole="alert" style={styles.errorText}>{passwordError}</Text> : null}
        {passwordNotice ? <Text style={styles.successText}>{passwordNotice}</Text> : null}
        {passwordNotice ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => void onLogout()}
            style={styles.secondaryButton}
          >
            <Text style={styles.secondaryButtonText}>Sign out now</Text>
          </Pressable>
        ) : null}
        <Pressable
          accessibilityRole="button"
          disabled={passwordBusy || currentPassword.length === 0 || newPassword.length < 12}
          onPress={() => void changePassword()}
          style={[styles.secondaryButton, passwordBusy && styles.buttonDisabled]}
        >
          {passwordBusy ? <ActivityIndicator color="#B9F36A" /> : <Text style={styles.secondaryButtonText}>Update password</Text>}
        </Pressable>
      </View>
      <Pressable
        accessibilityRole="button"
        disabled={busy}
        onPress={() => void saveProfile()}
        style={[styles.primaryButton, busy && styles.buttonDisabled]}
      >
        {busy ? <ActivityIndicator color="#0D1413" /> : <Text style={styles.primaryButtonText}>Save profile</Text>}
      </Pressable>
    </View>
  );
}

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
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={[styles.choice, selected && styles.choiceSelected]}
    >
      <Text style={[styles.choiceText, selected && styles.choiceTextSelected]}>{label}</Text>
    </Pressable>
  );
}

const styles = {
  modalBackdrop: {
    flex: 1,
    justifyContent: "center" as const,
    paddingHorizontal: 14,
    paddingVertical: 18,
    backgroundColor: "rgba(0, 0, 0, 0.76)",
  },
  wizardModal: {
    maxHeight: "94%" as const,
    backgroundColor: "#0D1413",
    borderColor: "#293832",
    borderWidth: 1,
    borderRadius: 22,
    padding: 16,
  },
  wizardKicker: {
    color: "#B9F36A",
    fontSize: 11,
    fontWeight: "800" as const,
    letterSpacing: 0.7,
  },
  wizardProgress: {
    height: 5,
    overflow: "hidden" as const,
    backgroundColor: "#293832",
    borderRadius: 3,
    marginTop: 10,
  },
  wizardProgressFill: {
    height: "100%" as const,
    backgroundColor: "#B9F36A",
    borderRadius: 3,
  },
  wizardScroll: {
    flexShrink: 1,
  },
  wizardContent: {
    paddingTop: 4,
    paddingBottom: 8,
  },
  wizardActions: {
    flexDirection: "row" as const,
    alignItems: "stretch" as const,
    gap: 10,
    paddingTop: 10,
  },
  wizardPrimaryButton: {
    flex: 1,
  },
  profileTitle: {
    color: "#F5F7F1",
    fontSize: 24,
    fontWeight: "800" as const,
  },
  profileIntro: {
    color: "#87968B",
    fontSize: 13,
    lineHeight: 19,
    marginTop: 7,
    marginBottom: 15,
  },
  profileCard: {
    gap: 12,
    backgroundColor: "#141E1B",
    borderColor: "#293832",
    borderWidth: 1,
    borderRadius: 18,
    padding: 16,
    marginBottom: 13,
  },
  profileSectionTitle: {
    color: "#F5F7F1",
    fontSize: 17,
    fontWeight: "800" as const,
    marginBottom: 3,
  },
  field: {
    gap: 7,
  },
  fieldLabel: {
    color: "#C2CDC4",
    fontSize: 12,
    fontWeight: "700" as const,
    marginTop: 4,
  },
  input: {
    minHeight: 48,
    color: "#F5F7F1",
    backgroundColor: "#0D1413",
    borderColor: "#293832",
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 13,
    fontSize: 14,
  },
  multilineInput: {
    minHeight: 84,
    paddingTop: 12,
  },
  readOnlyInput: {
    color: "#87968B",
    backgroundColor: "#17201B",
    borderColor: "#3B4A41",
  },
  choiceList: {
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    gap: 8,
  },
  choice: {
    minHeight: 38,
    justifyContent: "center" as const,
    borderColor: "#293832",
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 11,
  },
  choiceSelected: {
    backgroundColor: "#B9F36A",
    borderColor: "#B9F36A",
  },
  choiceText: {
    color: "#C2CDC4",
    fontSize: 12,
    fontWeight: "700" as const,
  },
  choiceTextSelected: {
    color: "#0D1413",
  },
  profilePhoto: {
    width: 84,
    height: 84,
    borderRadius: 42,
    borderColor: "#293832",
    borderWidth: 1,
  },
  secondaryButton: {
    minHeight: 43,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    borderColor: "#435649",
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
  },
  secondaryButtonText: {
    color: "#B9F36A",
    fontSize: 13,
    fontWeight: "800" as const,
  },
  fieldHint: {
    color: "#87968B",
    fontSize: 11,
  },
  privacyNote: {
    color: "#C2CDC4",
    backgroundColor: "#192521",
    borderColor: "#293832",
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    fontSize: 12,
    lineHeight: 18,
  },
  primaryButton: {
    minHeight: 50,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: "#B9F36A",
    borderRadius: 15,
    paddingHorizontal: 18,
    marginTop: 1,
  },
  primaryButtonText: {
    color: "#0D1413",
    fontSize: 14,
    fontWeight: "800" as const,
  },
  buttonDisabled: {
    opacity: 0.55,
  },
  errorText: {
    color: "#FF9A8B",
    fontSize: 13,
    lineHeight: 19,
    marginVertical: 10,
  },
  successText: {
    color: "#B9F36A",
    fontSize: 13,
    fontWeight: "700" as const,
    marginVertical: 10,
  },
};
