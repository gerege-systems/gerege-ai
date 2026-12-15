import { memo, useMemo, useCallback } from 'react';
import { useAtom } from 'jotai';
import { ListChecks } from 'lucide-react';
import { useSetRecoilState } from 'recoil';
import { IconButton, TooltipAnchor } from '@librechat/client';
import { pendingManualSkillsByConvoId } from '@librechat/chat/react';
import {
  Permissions,
  SkillsScope,
  PermissionTypes,
  isEphemeralAgentId,
  defaultAgentCapabilities,
  resolveAgentSkillsScope,
} from 'librechat-data-provider';
import { useLocalize, useHasAccess, useAgentCapabilities, useSkillActiveState } from '~/hooks';
import { useAgentsMapContext, useBadgeRowContext } from '~/Providers';
import { filterSkillsForPopover } from './SkillsCommand';
import { useSkillsInfiniteQuery } from '~/data-provider';
import { ephemeralAgentByConvoId } from '~/store';
import { cn } from '~/utils';

/** The Gerege Work plugin skill (`plugin/gerege-work/skills/plan-first`). */
export const PLAN_FIRST_SKILL = 'plan-first';

/**
 * Composer toggle that applies the `plan-first` skill to the next message.
 *
 * It stages the skill on the same per-conversation queue as the `$` command and
 * the palette, so the submit pipeline sends it as a manual skill and clears it.
 * Hidden when this agent cannot invoke the skill, since the server would
 * silently skip it.
 */
function PlanFirst({
  conversationId,
  agentId,
  disabled = false,
}: {
  conversationId: string;
  agentId?: string | null;
  disabled?: boolean;
}) {
  const localize = useLocalize();
  const context = useBadgeRowContext();
  const agentsMap = useAgentsMapContext();
  const { isActive } = useSkillActiveState();
  const { skillsEnabled } = useAgentCapabilities(
    context?.agentsConfig?.capabilities ?? defaultAgentCapabilities,
  );
  const canUseSkills = useHasAccess({
    permissionType: PermissionTypes.SKILLS,
    permission: Permissions.USE,
  });
  const ephemeral = !agentId || isEphemeralAgentId(agentId);
  const setEphemeralAgent = useSetRecoilState(ephemeralAgentByConvoId(conversationId));
  const [staged, setStaged] = useAtom(pendingManualSkillsByConvoId(conversationId));

  /* One small search request instead of the whole catalog the palette walks. */
  const { data } = useSkillsInfiniteQuery(
    { search: PLAN_FIRST_SKILL, limit: 10 },
    { enabled: canUseSkills && skillsEnabled },
  );

  const available = useMemo(() => {
    const skill = data?.pages[0]?.skills.find((item) => item.name === PLAN_FIRST_SKILL);
    if (!skill) {
      return false;
    }
    /* Same scope rule as the palette and `$` command (backend `resolveAgentScopedSkillIds`). */
    let agentSkillIds: string[] | undefined;
    if (!ephemeral) {
      const agent = agentsMap?.[agentId ?? ''];
      if (!agent || agent.skills_enabled !== true) {
        return false;
      }
      const scope = resolveAgentSkillsScope(agent.skills, agent.skills_enabled, agent.skills_scope);
      if (scope === SkillsScope.none) {
        return false;
      }
      agentSkillIds = scope === SkillsScope.all ? undefined : (agent.skills ?? []);
    }
    return filterSkillsForPopover([skill], { agentSkillIds, isActive }).length > 0;
  }, [data, ephemeral, agentsMap, agentId, isActive]);

  const on = staged.includes(PLAN_FIRST_SKILL);

  const toggle = useCallback(() => {
    if (on) {
      setStaged((prev) => prev.filter((name) => name !== PLAN_FIRST_SKILL));
      return;
    }
    /* The plan's approve/edit card is the ask_user_question tool. A saved agent
       keeps its own tool list; an ephemeral one is equipped for the card here. */
    setEphemeralAgent((prev) => ({
      ...(prev ?? {}),
      skills: true,
      ...(ephemeral && { ask_user_question: true }),
    }));
    setStaged((prev) => (prev.includes(PLAN_FIRST_SKILL) ? prev : [...prev, PLAN_FIRST_SKILL]));
  }, [on, ephemeral, setEphemeralAgent, setStaged]);

  if (!available) {
    return null;
  }

  const label = localize(on ? 'com_ui_plan_first_on' : 'com_ui_plan_first');
  return (
    <TooltipAnchor
      description={label}
      disabled={disabled}
      render={
        <IconButton
          label={label}
          aria-pressed={on}
          size="md"
          shape="composer"
          variant={on ? 'default' : 'ghost'}
          onClick={toggle}
          disabled={disabled}
        >
          <ListChecks
            aria-hidden="true"
            className={cn('size-5', on ? 'text-text-primary' : 'text-text-secondary')}
          />
        </IconButton>
      }
    />
  );
}

export default memo(PlanFirst);
