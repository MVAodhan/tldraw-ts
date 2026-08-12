import { useState } from "react";
import { useConvexQuery, useConvexMutation } from "@convex-dev/react-query";
import { useConvexAuth } from "@convex-dev/auth/react";
import { api } from "convex/_generated/api";
import type { Doc } from "convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import {
  Loader2,
  Share2,
  UserPlus,
  Copy,
  Check,
  Trash2,
  Crown,
} from "lucide-react";

/**
 * Phase 5 — sharing & permissions panel.
 *
 * Rendered from the canvas top bar. Owners see the full management UI (member
 * list, invite-by-email, role dropdowns, remove, share-link toggle). Editors see
 * the member list and share-link toggle but no management controls. Viewers see
 * nothing (the panel isn't rendered for them).
 */
export function SharePanel({
  project,
}: {
  project: Doc<"projects"> & { role: string };
}) {
  const { isAuthenticated } = useConvexAuth();
  const [open, setOpen] = useState(false);

  const isOwner = project.role === "owner";
  const isEditor = project.role === "editor";

  if (!isAuthenticated) return null;
  // Only owner/editor get the share button.
  if (!isOwner && !isEditor) return null;

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        render={
          <Button variant="outline" size="sm">
            <Share2 />
            Share
          </Button>
        }
      />
      <SheetContent side="right" className="w-full sm:max-w-sm">
        <SheetHeader>
          <SheetTitle>Share room</SheetTitle>
          <SheetDescription>
            Invite collaborators and control who can edit.
          </SheetDescription>
        </SheetHeader>

        <div className="flex flex-col gap-6 overflow-y-auto px-4 pb-4">
          {isOwner && <InviteForm projectId={project._id} />}
          <MemberList project={project} canManage={isOwner} />
          <ShareLink project={project} canToggle={isOwner} />
        </div>
      </SheetContent>
    </Sheet>
  );
}

function InviteForm({ projectId }: { projectId: Doc<"projects">["_id"] }) {
  const invite = useConvexMutation(api.projectMembers.invite);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"editor" | "viewer">("editor");
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(
    null
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    setSubmitting(true);
    try {
      await invite({ projectId, email, role });
      setEmail("");
      setMessage({ ok: true, text: "Invited!" });
    } catch (err) {
      setMessage({
        ok: false,
        text: err instanceof Error ? err.message : "Something went wrong",
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-2">
      <p className="text-sm font-medium">Invite by email</p>
      <div className="flex items-center gap-2">
        <Input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="teammate@example.com"
          required
          className="min-w-0 flex-1"
        />
        <Select value={role} onValueChange={(v) => setRole(v as any)}>
          <SelectTrigger size="sm" aria-label="Role">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="editor">Editor</SelectItem>
            <SelectItem value="viewer">Viewer</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <Button type="submit" disabled={submitting} size="sm">
        {submitting ? (
          <Loader2 className="size-4 animate-spin" />
        ) : (
          <UserPlus className="size-4" />
        )}
        Invite
      </Button>
      {message && (
        <p
          className={
            message.ok
              ? "text-sm text-emerald-600"
              : "text-sm text-destructive"
          }
        >
          {message.text}
        </p>
      )}
    </form>
  );
}

function MemberList({
  project,
  canManage,
}: {
  project: Doc<"projects"> & { role: string };
  canManage: boolean;
}) {
  const members = useConvexQuery(api.projectMembers.list, {
    projectId: project._id,
  });
  const updateRole = useConvexMutation(api.projectMembers.updateRole);
  const removeMember = useConvexMutation(api.projectMembers.removeMember);

  if (members === undefined) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        Loading members…
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-medium">Members</p>
      <ul className="flex flex-col gap-1.5">
        {/* Owner row */}
        <MemberRow
          name="You"
          email="Owner"
          role="owner"
          isOwner
          canManage={false}
        />
        {members.map((member) => (
          <MemberRow
            key={member.userId}
            name={member.name}
            email={member.email}
            role={member.role}
            canManage={canManage}
            onRoleChange={(role) =>
              updateRole({ projectId: project._id, userId: member.userId, role })
            }
            onRemove={() =>
              removeMember({ projectId: project._id, userId: member.userId })
            }
          />
        ))}
      </ul>
    </div>
  );
}

function MemberRow({
  name,
  email,
  role,
  isOwner = false,
  canManage,
  onRoleChange,
  onRemove,
}: {
  name: string;
  email: string;
  role: "owner" | "editor" | "viewer";
  isOwner?: boolean;
  canManage: boolean;
  onRoleChange?: (role: "editor" | "viewer") => void;
  onRemove?: () => void;
}) {
  return (
    <li className="flex items-center gap-2 rounded-lg border border-border bg-card px-2.5 py-2">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-foreground">{name}</p>
        <p className="truncate text-xs text-muted-foreground">{email}</p>
      </div>
      {isOwner ? (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground">
          <Crown className="size-3.5" />
          Owner
        </span>
      ) : canManage ? (
        <div className="flex items-center gap-1">
          <Select value={role} onValueChange={(v) => onRoleChange?.(v as any)}>
            <SelectTrigger size="sm" aria-label="Role">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="editor">Editor</SelectItem>
              <SelectItem value="viewer">Viewer</SelectItem>
            </SelectContent>
          </Select>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Remove member"
            onClick={onRemove}
            className="text-muted-foreground hover:text-destructive"
          >
            <Trash2 className="size-4" />
          </Button>
        </div>
      ) : (
        <span className="text-xs font-medium capitalize text-muted-foreground">
          {role}
        </span>
      )}
    </li>
  );
}

function ShareLink({
  project,
  canToggle,
}: {
  project: Doc<"projects"> & { role: string };
  canToggle: boolean;
}) {
  const setShareLevel = useConvexMutation(api.projects.setShareLevel);
  const [copied, setCopied] = useState(false);

  const anyoneWithLink = project.shareLevel === "anyone-with-link";
  const url =
    typeof window !== "undefined"
      ? `${window.location.origin}/project/${project._id}`
      : "";

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard unavailable — ignore.
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-medium">Share link</p>
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm text-muted-foreground">
          Anyone with the link can view
        </span>
        <Switch
          checked={anyoneWithLink}
          disabled={!canToggle}
          onCheckedChange={(checked) =>
            setShareLevel({
              id: project._id,
              shareLevel: checked ? "anyone-with-link" : "private",
            })
          }
        />
      </div>
      {anyoneWithLink && (
        <div className="flex items-center gap-2">
          <Input value={url} readOnly className="min-w-0 flex-1 text-xs" />
          <Button variant="outline" size="sm" onClick={handleCopy}>
            {copied ? (
              <Check className="size-4 text-emerald-500" />
            ) : (
              <Copy className="size-4" />
            )}
          </Button>
        </div>
      )}
    </div>
  );
}
