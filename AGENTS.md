## Vehicle expenses
- Keep vehicle charge preview, generation, settlement and removal in dedicated modules and permission-scoped RPCs; this prevents financial amount rules from leaking into date-only fleet workflows.
- Persist each document's generated-cycle watermark independently of installments; deleting installments must not reopen a previously generated year.

## Development history
- Normalize system identifiers on database writes and in the shared history hook; reports and filters must use canonical keys while preserving legacy locks and recorded hours.

## Expense cost centers
- Guard permanent cost-center deletion in database RLS and a dependency-checking trigger; UI checks alone cannot protect linked records or prevent unauthorized deletion.

## Expense property situations
- Share property situation options, labels and validation through `despesasImovelSituacao`; this keeps forms, filters and history aligned with the database constraint.

## Expense accounts and status
- Enforce operational bank-account assignments in database policies and mutation triggers, separately from administrative catalogue access; unassigned historical links must remain editable without disclosing account details.
- Normalize due status in a non-recursive database trigger using a shared business-day function; date edits and background jobs must follow the same rule.

## Vacation sale allocation
- Resolve accountant allocation independently from internal enjoyed-day distribution through shared sale helpers; the explicit both-period allocation must never be read as a third vacation period or inferred from exception sale amounts.
## Phone lines
- Phone lines read units, sectors and collaborators from the vacation system only through a permission-scoped lookup RPC; Despesas users must not need vacation-system access to fill those fields.

## Vacation single period
- 30-day single-period vacations use `ferias_ferias.periodo_unico`, allowed as standard or justified exception, enforced by a database trigger (30 days minus up to 10 sold, no Q2); null Q2 alone must never be read as a single period. The official end already excludes sold days, so displays subtract sales only through `vendaADescontar` (`feriasPeriodoUnico`) to avoid discounting twice.

## Vacation internal movements
- Keep advance vacation debts separate from official accountant records; shared acquisition balances and database triggers prevent reusing enjoyed days.
- Early-return credits and actual-gozo changes use permission-scoped atomic RPCs with expected-date and dependency validation; credit application and consumption are atomic to prevent double use, and official vacation dates stay unchanged.

## Annual vacation preference reports
- Use the shared filled-data PDF exporter in both annual-form entry points with the full filtered dataset, not paginated rows; export stored dates and sale requests without inferring effective vacation dates or completed sales.

## Work schedules and hourly balances
- Keep `escala_trabalho_*` separate from broker schedules and vacation/day-off day credits, under the existing vacation-system permission scope; this prevents cross-module balance and access leakage.
- Expose security-invoker RPC wrappers over permission-checked implementations in the non-exposed `escala_trabalho_privado` schema; revoke anonymous access and direct operational writes so every hour consumption is atomic and serialized per employee.
- Store integer-minute origins and consumptions, reserve hours when preparing payment, and reverse dependents before origins; available and reserved credits must remain separate to prevent double spending.
- Copy group identity, employee home unit/sector and available/reserved balances into immutable allocation snapshots; editing a template or a later balance must not rewrite a historical Saturday.
- Run the rollback-only SQL suites in `db/tests/escala_trabalho_*.sql` through the migration tool and the API access tests alongside existing Vitest tests; fixtures must never remain in production.
- Save work-group templates and membership atomically through a permission-checked RPC with an expected update timestamp; deactivate rather than delete templates, and never mutate dated allocation snapshots when editing a template.
- Allocate, transfer and remove Saturday staff only through the atomic `escala_trabalho_*` RPCs, which reuse the shared conflict check (same-day unit duplication, leave, inactivity) and reject the whole request with every reason; the UI preview is advisory and must never be the only guard.
- Saturday opening hours are user-entered per date and unit; a duration change syncs pending allocations by trigger and is blocked once attendance is confirmed, so snapshots never disagree with confirmed work.
- Build overtime reports from shared report helpers over non-reversed payment items grouped by competence; the accountant variant must never receive monetary columns in any output.
- Share `BaixaHorasDialog` across hours and timeline; compute preview allocations in `escalaTrabalhoBaixas` and revalidate selected origins atomically in the permission-scoped RPC so filters never consume hidden entries.
- Group compensations by `grupo_baixa_id` and reverse the entire group; presence-linked movements reverse only with presence, preventing one-sided debt/credit or attendance inconsistencies.
- Restrict permanent work-schedule cleanup to an active superadmin RPC with a typed confirmation and reason; serialize deletes, preserve other employees/shared parents, and keep only the deletion summary audit.

## Security hardening
- Privileged routines live in `*_interno` functions without client grants; public wrappers check tab permission and cost-center scope first.
- Permission lookups answer only for the caller, admins or internal jobs; always pass `auth.uid()`.
- Role and system-access helpers also require `conta_ativa`; deactivation is a ban, so stored roles alone must never grant access.
- Read-only report RPCs run as security invoker with no anonymous grant, so table RLS decides what each caller sees.
- `atualizar_status_ferias` only writes for Férias editors; a daily cron runs the internal routine for everyone else.
- `despesas-scheduler` requires the one-time `x-scheduler-token` its cron job stores; never expose it without that check.
- Log ids only, never emails, names or user metadata; pass CSV text through `neutralizarFormulaCsv`.
- `invite-user` ignores request-supplied systems on resend for scoped admins; never widen it without the scope check.
- By owner decision, admins may invite any email, admins may edit their own Despesas cost-center and bank-account permissions, and Férias editors create day-off credits freely; do not add restrictions there.

## Vacation generator
- Every start date the generator proposes, adjusts or suggests goes through `feriasRegrasInicio` (settings + registered holidays); manual edits in the preview are allowed but flagged and saved as exceptions, so configured start rules are never bypassed silently.
- Saving a preview goes through `resumoSalvamento` and a confirmation whenever a form would stay pending or a vacation would be saved as an exception; unselected conflicts must never be dropped silently.
- Detect too-close periods only through `feriasMesesSeguidos` and build date suggestions only through `janelasLivres` (preview) / `sugestoesCadastro` (manual dialog); a second copy of either rule lets the generator and the manual form disagree on what needs confirmation.
- The sale period comes from the annual form (`quinzena_venda`, default second period) and is persisted with matching per-period day columns; never hard-code the period in the generator.


## Attendance and overtime rates
- Calculate actual morning/afternoon attendance through `escalaTrabalhoPresenca` and validate clock times in the permission-scoped attendance RPC; confirmation automatically consumes eligible debts then creates only the surplus credit, while allocation alone never posts hours.
- Resolve current cargo HE tariffs through the shared `useTarifaHe`/`TarifaHeCampo`; exceptional rates require an explicit operation flag and reason, checked in the payment RPC, and payment items preserve historical values and cargo identity.
- Keep monthly balance forecasts in `escalaTrabalhoSaldosMensais`, separate from prepared/paid reports; available credits exclude active consumption, forecasts use current cargo rates and are not immutable closing snapshots. Accountant exports allow only non-monetary columns.
- Share manual entry/edit apportionment through `escalaTrabalhoApuracao`/`CamposApuracaoHoras`: point mode posts only worked-minus-day-journey, direct mode posts the entered quantity; retain mode/point/journey in justification and never recalculate legacy entries on open. Keep write-offs and Saturday attendance on their own existing calculators to avoid changing their meaning.
- Hours tab and balance PDF share `escalaTrabalhoBaixas` balances/status.
- Fix a wrong date, time, type or reason of an hour entry in place through the `escala_trabalho_editar_horas` RPC (shared `EditarLancamentoDialog`, prefilled by `lerPonto`); reversal is only for entries that should not exist. The validation trigger accepts the change only inside that RPC, never below the amount already written off, and presence-created entries are corrected by undoing the presence.

## Broker schedule equity
- Decide whether a broker may take an external shift only through `getCandidateBlock`, shared by allocation and the final balancing stage; rules checked elsewhere let the two disagree and recreate uneven weeks.
- Keep `rebalanceExternalEquity` (pure algorithm in `scheduleEquity`) as the last external stage, after emergency allocation and before weekday internals; any later external stage must be followed by it so nobody ends two or more shifts above an eligible colleague.
- Mutate external assignments only through `registerExternal`/`releaseExternal` (exact inverses); partial manual bookkeeping leaves Bessa, weekend and consecutive-day counters wrong.

## Vacation acquisition period
- Resolve the acquisition period of generated vacations only through `feriasPeriodoAquisitivo` (due period, skipping exhausted ones, blank when balance is partial); `ferias_proteger_retorno` must not block status-only updates, or one record without a period stops the status routine for everyone.
