import { useEffect } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { BookOpen, MessageCircleQuestion, Save, UserRound } from "lucide-react";
import { Controller, useForm } from "react-hook-form";
import { z } from "zod";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { usePreferences, useSavePreferences } from "@/hooks/useWorkspaceStore";
import { useToast } from "@/hooks/useToast";
import type { ExplanationDepth, LearnerCategory } from "@/types/domain";
import { formatShortDate } from "@/utils/formatters";

const settingsSchema = z.object({
  fullName: z.string().trim().min(2, "Full name must be at least 2 characters.").max(100, "Use 100 characters or fewer."),
  learnerCategory: z.enum(["school", "college", "competitive_exam", "independent", "professional"]),
  timezone: z
    .string()
    .trim()
    .min(2, "Enter a valid IANA timezone like UTC or Asia/Kolkata.")
    .regex(/^[A-Za-z_]+(\/[A-Za-z_+\-0-9]+)*$/, "Use an IANA name such as UTC or Asia/Kolkata."),
  defaultExplanationDepth: z.enum(["beginner", "intermediate", "advanced", "exam_focused"]),
  preferredQuizDifficulty: z.enum(["adaptive", "easy", "medium", "hard"]),
  dailyStudyGoalMinutes: z.coerce
    .number()
    .int("Use a whole number of minutes.")
    .min(5, "Minimum daily goal is 5 minutes.")
    .max(720, "Maximum daily goal is 720 minutes."),
  tutorHintStrictness: z.enum(["socratic", "guided", "concise"]),
});

type SettingsValues = z.infer<typeof settingsSchema>;

export function SettingsPage() {
  const { toast } = useToast();
  const { data: preferences } = usePreferences();
  const savePreferences = useSavePreferences();

  const {
    control,
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty },
  } = useForm<SettingsValues>({
    resolver: zodResolver(settingsSchema),
    defaultValues: {
      fullName: preferences.fullName,
      learnerCategory: preferences.learnerCategory,
      timezone: preferences.timezone,
      defaultExplanationDepth: preferences.defaultExplanationDepth,
      preferredQuizDifficulty: preferences.preferredQuizDifficulty,
      dailyStudyGoalMinutes: preferences.dailyStudyGoalMinutes,
      tutorHintStrictness: preferences.tutorHintStrictness,
    },
  });

  useEffect(() => {
    reset({
      fullName: preferences.fullName,
      learnerCategory: preferences.learnerCategory,
      timezone: preferences.timezone,
      defaultExplanationDepth: preferences.defaultExplanationDepth,
      preferredQuizDifficulty: preferences.preferredQuizDifficulty,
      dailyStudyGoalMinutes: preferences.dailyStudyGoalMinutes,
      tutorHintStrictness: preferences.tutorHintStrictness,
    });
  }, [preferences, reset]);

  const onSave = (values: SettingsValues) => {
    savePreferences.mutate(
      {
        fullName: values.fullName.trim(),
        learnerCategory: values.learnerCategory as LearnerCategory,
        timezone: values.timezone.trim(),
        defaultExplanationDepth: values.defaultExplanationDepth as ExplanationDepth,
        preferredQuizDifficulty: values.preferredQuizDifficulty,
        dailyStudyGoalMinutes: values.dailyStudyGoalMinutes,
        tutorHintStrictness: values.tutorHintStrictness,
      },
      {
        onSuccess: (saved) => {
          reset(values);
          toast({
            variant: "success",
            title: "Preferences saved on this device",
            description: `Saved at ${new Date(saved.saved_at ?? Date.now()).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}. Not synced to an account.`,
          });
        },
        onError: (error) => {
          toast({
            variant: "error",
            title: "Preferences were not saved",
            description: error instanceof Error ? error.message : "This browser blocked local storage.",
          });
        },
      },
    );
  };

  return (
    <form onSubmit={handleSubmit(onSave)} noValidate className="min-w-0">
      <div className="border-b border-border pb-5">
        <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-primary-soft">
          Personal learning
        </p>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <h2 className="font-heading text-[17px] font-bold text-foreground">Make this workspace yours</h2>
          {preferences.saved_at ? (
            <Badge variant="success">Saved {formatShortDate(preferences.saved_at)}</Badge>
          ) : (
            <Badge variant="secondary">No saved preferences</Badge>
          )}
        </div>
        <p className="mt-1.5 max-w-xl text-xs leading-relaxed text-foreground-secondary">
          Set your learner profile and choose how study sessions should be tailored. Preferences are
          stored in this browser and shape the Studio and Quiz defaults.
        </p>
      </div>

      <section className="border-b border-border py-6">
        <div className="flex items-center gap-2.5">
          <UserRound aria-hidden="true" className="h-4 w-4 text-foreground-muted" />
          <h3 className="font-heading text-[13px] font-bold text-foreground">Learner profile</h3>
        </div>
        <p className="mt-1 max-w-2xl text-[11px] leading-relaxed text-foreground-muted">
          Your learning context and timezone help shape the workspace and future revision dates.
        </p>
        <div className="mt-4 grid min-w-0 max-w-3xl gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="settings-name">Full name</Label>
            <Input
              id="settings-name"
              placeholder="Your name"
              aria-invalid={Boolean(errors.fullName)}
              aria-describedby={errors.fullName ? "settings-name-error" : undefined}
              {...register("fullName")}
            />
            {errors.fullName ? <p id="settings-name-error" className="text-xs text-danger">{errors.fullName.message}</p> : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="settings-category">Learner category</Label>
            <Controller
              control={control}
              name="learnerCategory"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="settings-category"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="school">School student</SelectItem>
                    <SelectItem value="college">College student</SelectItem>
                    <SelectItem value="competitive_exam">Competitive exam candidate</SelectItem>
                    <SelectItem value="independent">Independent learner</SelectItem>
                    <SelectItem value="professional">Professional</SelectItem>
                  </SelectContent>
                </Select>
              )}
            />
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="settings-tz">Timezone</Label>
            <Input
              id="settings-tz"
              className="font-mono"
              placeholder="Asia/Kolkata"
              aria-invalid={Boolean(errors.timezone)}
              aria-describedby={errors.timezone ? "settings-tz-error" : undefined}
              {...register("timezone")}
            />
            {errors.timezone ? <p id="settings-tz-error" className="text-xs text-danger">{errors.timezone.message}</p> : null}
          </div>
        </div>
      </section>

      <section className="border-b border-border py-6">
        <div className="flex items-center gap-2.5">
          <BookOpen aria-hidden="true" className="h-4 w-4 text-foreground-muted" />
          <h3 className="font-heading text-[13px] font-bold text-foreground">Learning preferences</h3>
        </div>
        <p className="mt-1 max-w-2xl text-[11px] leading-relaxed text-foreground-muted">
          Choose the explanation depth, quiz challenge, and daily pace that feel right for you.
        </p>
        <div className="mt-4 grid min-w-0 max-w-3xl gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="settings-depth">Default explanation depth</Label>
            <Controller
              control={control}
              name="defaultExplanationDepth"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="settings-depth"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="beginner">Beginner</SelectItem>
                    <SelectItem value="intermediate">Intermediate</SelectItem>
                    <SelectItem value="advanced">Advanced</SelectItem>
                    <SelectItem value="exam_focused">Exam focused</SelectItem>
                  </SelectContent>
                </Select>
              )}
            />
            <p className="text-[10px] text-foreground-muted">Used as the starting depth in Learning Studio.</p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="settings-difficulty">Preferred quiz difficulty</Label>
            <Controller
              control={control}
              name="preferredQuizDifficulty"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="settings-difficulty"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="adaptive">Adaptive</SelectItem>
                    <SelectItem value="easy">Easy</SelectItem>
                    <SelectItem value="medium">Medium</SelectItem>
                    <SelectItem value="hard">Hard</SelectItem>
                  </SelectContent>
                </Select>
              )}
            />
            <p className="text-[10px] text-foreground-muted">Used as the starting difficulty in Adaptive Quizzes.</p>
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="settings-goal">Daily study goal (minutes)</Label>
            <div className="relative max-w-[280px]">
              <Input
                id="settings-goal"
                type="number"
                min={5}
                max={720}
                className="pr-16"
                aria-invalid={Boolean(errors.dailyStudyGoalMinutes)}
                aria-describedby={errors.dailyStudyGoalMinutes ? "settings-goal-error" : "settings-goal-help"}
                {...register("dailyStudyGoalMinutes")}
              />
              <span className="pointer-events-none absolute right-3.5 top-3 text-[11px] text-foreground-muted">minutes</span>
            </div>
            {errors.dailyStudyGoalMinutes ? (
              <p id="settings-goal-error" className="text-xs text-danger">{errors.dailyStudyGoalMinutes.message}</p>
            ) : (
              <p id="settings-goal-help" className="text-[10px] text-foreground-muted">
                Choose a goal from 5 minutes to 12 hours.
              </p>
            )}
          </div>
        </div>
      </section>

      <section className="border-b border-border py-6">
        <div className="flex items-center gap-2.5">
          <MessageCircleQuestion aria-hidden="true" className="h-4 w-4 text-foreground-muted" />
          <h3 className="font-heading text-[13px] font-bold text-foreground">Tutor guidance</h3>
        </div>
        <p className="mt-1 max-w-2xl text-[11px] leading-relaxed text-foreground-muted">
          Adjust how much help the tutor offers before you reach an answer.
        </p>
        <div className="mt-4 max-w-xl space-y-1.5">
          <Label htmlFor="settings-tutor">Guidance style</Label>
          <Controller
            control={control}
            name="tutorHintStrictness"
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger id="settings-tutor"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="socratic">Socratic · questions before answers</SelectItem>
                  <SelectItem value="guided">Guided · progressive hints</SelectItem>
                  <SelectItem value="concise">Concise · direct explanations</SelectItem>
                </SelectContent>
              </Select>
            )}
          />
        </div>
      </section>

      <div className="flex flex-col gap-3 border-t border-border py-5 sm:flex-row sm:items-center sm:justify-between">
        <p className="max-w-xl text-[11px] leading-relaxed text-foreground-muted">
          Preferences are saved in this browser only. Account sync is not connected, so another device
          will not see them.
        </p>
        <Button type="submit" className="sm:min-w-48">
          <Save aria-hidden="true" className="h-4 w-4" />
          Save preferences
        </Button>
      </div>
      <p className="text-[10px] text-foreground-muted" aria-live="polite">
        {isDirty ? "You have unsaved changes." : "All shown values are saved on this device."}
      </p>
    </form>
  );
}
