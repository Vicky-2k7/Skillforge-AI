import { useEffect } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  BookOpen,
  Database,
  MessageCircleQuestion,
  Save,
  UserRound,
  type LucideIcon,
} from "lucide-react";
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
  fullName: z
    .string()
    .trim()
    .min(2, "Full name must be at least 2 characters.")
    .max(100, "Use 100 characters or fewer."),
  learnerCategory: z.enum(["school", "college", "competitive_exam", "independent", "professional"]),
  timezone: z
    .string()
    .trim()
    .min(2, "Enter a valid IANA timezone like UTC or Asia/Kolkata.")
    .regex(/^[A-Za-z_]+(\/[A-Za-z_+\-0-9]+)*$/, "Use an IANA name such as UTC or Asia/Kolkata."),
  defaultExplanationDepth: z.enum(["beginner", "intermediate", "advanced", "exam_focused"]),
  preferredQuizDifficulty: z.enum(["adaptive", "easy", "medium", "hard"]),
  dailyStudyGoalMinutes: z
    .number()
    .int("Use a whole number of minutes.")
    .min(5, "Minimum daily goal is 5 minutes.")
    .max(720, "Maximum daily goal is 720 minutes."),
  tutorHintStrictness: z.enum(["socratic", "guided", "concise"]),
});

type SettingsValues = z.infer<typeof settingsSchema>;

const SECTION_LINKS: Array<{ id: string; label: string; icon: LucideIcon }> = [
  { id: "settings-profile", label: "Profile details", icon: UserRound },
  { id: "settings-preferences", label: "Learning preferences", icon: BookOpen },
  { id: "settings-tutor", label: "Tutor guidance", icon: MessageCircleQuestion },
  { id: "settings-storage", label: "Local storage", icon: Database },
];

function scrollToSection(id: string) {
  const element = document.getElementById(id);
  if (!element) return;
  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  element.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
}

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
            description:
              error instanceof Error ? error.message : "This browser blocked local storage.",
          });
        },
      },
    );
  };

  return (
    <form onSubmit={handleSubmit(onSave)} noValidate className="min-w-0 space-y-4">
      {/* Header */}
      <section className="flex flex-col justify-between gap-3 border-b border-border pb-4 sm:flex-row sm:items-end">
        <div className="min-w-0">
          <p className="eyebrow text-primary-soft">Personalization and preferences</p>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <h2 className="font-heading text-[20px] font-bold leading-tight text-foreground">
              Make this workspace yours
            </h2>
            {preferences.saved_at ? (
              <Badge variant="success">Saved {formatShortDate(preferences.saved_at)}</Badge>
            ) : (
              <Badge variant="secondary">No saved preferences</Badge>
            )}
          </div>
          <p className="mt-1 max-w-2xl text-[12px] text-foreground-secondary">
            Set your learner profile and choose how study sessions are tailored. Preferences are
            stored in this browser and shape the Studio and Quiz defaults.
          </p>
        </div>
      </section>

      <div className="grid min-w-0 gap-4 lg:grid-cols-[208px_minmax(0,1fr)]">
        {/* Section index */}
        <aside className="h-fit lg:sticky lg:top-20">
          <nav className="panel overflow-hidden p-1.5" aria-label="Settings sections">
            {SECTION_LINKS.map((link) => {
              const Icon = link.icon;
              return (
                <button
                  key={link.id}
                  type="button"
                  onClick={() => scrollToSection(link.id)}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[12px] font-medium text-foreground-secondary transition-colors hover:bg-elevated hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <Icon aria-hidden="true" className="h-3.5 w-3.5 text-foreground-muted" />
                  {link.label}
                </button>
              );
            })}
          </nav>
          <div className="mt-3 hidden rounded-xl border border-border bg-surface p-3 lg:block">
            <p className="text-[11px] font-semibold text-foreground">Saved on this device</p>
            <p className="mt-1 text-[10px] leading-relaxed text-foreground-muted">
              Preferences change Studio depth and Quiz defaults here. They are not synced to an
              account yet.
            </p>
          </div>
        </aside>

        {/* Form sections */}
        <div className="min-w-0 space-y-3.5">
          <section id="settings-profile" className="panel scroll-mt-20 overflow-hidden">
            <div className="panel-head px-4">
              <div className="flex items-center gap-2">
                <UserRound aria-hidden="true" className="h-3.5 w-3.5 text-foreground-muted" />
                <h3 className="font-heading text-[13px] font-bold text-foreground">
                  Learner profile
                </h3>
              </div>
              <span className="meta">Section 01</span>
            </div>
            <div className="p-4">
              <p className="max-w-2xl text-[11px] leading-relaxed text-foreground-muted">
                Your learning context and timezone help shape the workspace and future revision
                dates.
              </p>
              <div className="mt-3 grid min-w-0 gap-3.5 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="settings-name">Full name</Label>
                  <Input
                    id="settings-name"
                    placeholder="Your name"
                    aria-invalid={Boolean(errors.fullName)}
                    aria-describedby={errors.fullName ? "settings-name-error" : undefined}
                    {...register("fullName")}
                  />
                  {errors.fullName ? (
                    <p id="settings-name-error" className="text-xs text-danger">
                      {errors.fullName.message}
                    </p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="settings-category">Learner category</Label>
                  <Controller
                    control={control}
                    name="learnerCategory"
                    render={({ field }) => (
                      <Select value={field.value} onValueChange={field.onChange}>
                        <SelectTrigger id="settings-category">
                          <SelectValue />
                        </SelectTrigger>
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
                    className="max-w-sm font-mono"
                    placeholder="Asia/Kolkata"
                    aria-invalid={Boolean(errors.timezone)}
                    aria-describedby={errors.timezone ? "settings-tz-error" : undefined}
                    {...register("timezone")}
                  />
                  {errors.timezone ? (
                    <p id="settings-tz-error" className="text-xs text-danger">
                      {errors.timezone.message}
                    </p>
                  ) : (
                    <p className="text-[10px] text-foreground-muted">
                      Use an IANA name such as UTC or Asia/Kolkata.
                    </p>
                  )}
                </div>
              </div>
            </div>
          </section>

          <section id="settings-preferences" className="panel scroll-mt-20 overflow-hidden">
            <div className="panel-head px-4">
              <div className="flex items-center gap-2">
                <BookOpen aria-hidden="true" className="h-3.5 w-3.5 text-foreground-muted" />
                <h3 className="font-heading text-[13px] font-bold text-foreground">
                  Learning preferences
                </h3>
              </div>
              <span className="meta">Section 02</span>
            </div>
            <div className="p-4">
              <p className="max-w-2xl text-[11px] leading-relaxed text-foreground-muted">
                Choose the explanation depth, quiz challenge, and daily pace that feel right for you.
              </p>
              <div className="mt-3 grid min-w-0 gap-3.5 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="settings-depth">Default explanation depth</Label>
                  <Controller
                    control={control}
                    name="defaultExplanationDepth"
                    render={({ field }) => (
                      <Select value={field.value} onValueChange={field.onChange}>
                        <SelectTrigger id="settings-depth">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="beginner">Beginner</SelectItem>
                          <SelectItem value="intermediate">Intermediate</SelectItem>
                          <SelectItem value="advanced">Advanced</SelectItem>
                          <SelectItem value="exam_focused">Exam focused</SelectItem>
                        </SelectContent>
                      </Select>
                    )}
                  />
                  <p className="text-[10px] text-foreground-muted">
                    Used as the starting depth in Learning Studio.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="settings-difficulty">Preferred quiz difficulty</Label>
                  <Controller
                    control={control}
                    name="preferredQuizDifficulty"
                    render={({ field }) => (
                      <Select value={field.value} onValueChange={field.onChange}>
                        <SelectTrigger id="settings-difficulty">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="adaptive">Adaptive</SelectItem>
                          <SelectItem value="easy">Easy</SelectItem>
                          <SelectItem value="medium">Medium</SelectItem>
                          <SelectItem value="hard">Hard</SelectItem>
                        </SelectContent>
                      </Select>
                    )}
                  />
                  <p className="text-[10px] text-foreground-muted">
                    Used as the starting difficulty in Adaptive Quizzes.
                  </p>
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="settings-goal">Daily study goal (minutes)</Label>
                  <div className="relative max-w-[260px]">
                    <Input
                      id="settings-goal"
                      type="number"
                      min={5}
                      max={720}
                      className="pr-16"
                      aria-invalid={Boolean(errors.dailyStudyGoalMinutes)}
                      aria-describedby={
                        errors.dailyStudyGoalMinutes ? "settings-goal-error" : "settings-goal-help"
                      }
                  {...register("dailyStudyGoalMinutes", { valueAsNumber: true })}
                    />
                    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-foreground-muted">
                      minutes
                    </span>
                  </div>
                  {errors.dailyStudyGoalMinutes ? (
                    <p id="settings-goal-error" className="text-xs text-danger">
                      {errors.dailyStudyGoalMinutes.message}
                    </p>
                  ) : (
                    <p id="settings-goal-help" className="text-[10px] text-foreground-muted">
                      Choose a goal from 5 minutes to 12 hours.
                    </p>
                  )}
                </div>
              </div>
            </div>
          </section>

          <section id="settings-tutor" className="panel scroll-mt-20 overflow-hidden">
            <div className="panel-head px-4">
              <div className="flex items-center gap-2">
                <MessageCircleQuestion aria-hidden="true" className="h-3.5 w-3.5 text-foreground-muted" />
                <h3 className="font-heading text-[13px] font-bold text-foreground">
                  Tutor guidance
                </h3>
              </div>
              <span className="meta">Section 03</span>
            </div>
            <div className="p-4">
              <p className="max-w-2xl text-[11px] leading-relaxed text-foreground-muted">
                Adjust how much help the tutor offers before you reach an answer.
              </p>
              <div className="mt-3 max-w-xl space-y-1.5">
                <Label htmlFor="settings-tutor">Guidance style</Label>
                <Controller
                  control={control}
                  name="tutorHintStrictness"
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger id="settings-tutor">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="socratic">Socratic · questions before answers</SelectItem>
                        <SelectItem value="guided">Guided · progressive hints</SelectItem>
                        <SelectItem value="concise">Concise · direct explanations</SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                />
              </div>
            </div>
          </section>

          <section id="settings-storage" className="panel scroll-mt-20 overflow-hidden">
            <div className="panel-head px-4">
              <div className="flex items-center gap-2">
                <Database aria-hidden="true" className="h-3.5 w-3.5 text-foreground-muted" />
                <h3 className="font-heading text-[13px] font-bold text-foreground">
                  Local storage
                </h3>
              </div>
              <span className="meta">Section 04</span>
            </div>
            <div className="p-4 text-[11px] leading-relaxed text-foreground-secondary">
              <p>
                Preferences, subjects, documents, notes, flashcards, quiz setups and revision tasks
                live in this browser only. Nothing is synced to an account, and clearing site data
                removes every local record.
              </p>
            </div>
          </section>

          {/* Save bar */}
          <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
            <p className="max-w-xl text-[11px] leading-relaxed text-foreground-muted">
              Preferences are saved in this browser only. Account sync is not connected, so another
              device will not see them.
            </p>
            <div className="flex shrink-0 flex-col items-stretch gap-1 sm:items-end">
              <Button type="submit" className="sm:min-w-44">
                <Save aria-hidden="true" className="h-4 w-4" />
                Save preferences
              </Button>
              <p className="text-[10px] text-foreground-muted" aria-live="polite">
                {isDirty ? "You have unsaved changes." : "All shown values are saved on this device."}
              </p>
            </div>
          </div>
        </div>
      </div>
    </form>
  );
}
