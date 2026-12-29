import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent, KeyboardEvent as ReactKeyboardEvent } from "react";
import Items from "../data/items.json";
import Quests from "../data/quests.json";
import Workbenches from "../data/workbenches.json";
import Projects from "../data/projects.json";
import logo from "../assets/logo.jpg";
import "./App.css";
import { Github, Kofi, Currency } from "../icons";

const MOBILE_MQ = "(max-width: 900px)";

type RarityName = "Common" | "Uncommon" | "Rare" | "Epic" | "Legendary";
type SortKey = "name" | "value" | "rarity";

interface LocaleBag {
	en?: string;
}

interface QtyMap {
	[id: string]: number | undefined;
}

interface Vendor {
	trader?: string;
	cost?: QtyMap;
	limit?: number;
	refreshSeconds?: number;
	requiredLevel?: number;
}

interface DroppedBy {
	id?: string;
	name: string;
	icon?: string;
}

interface Item {
	id: string;
	name: LocaleBag;
	description?: LocaleBag;
	type?: string;
	rarity?: string;
	value?: number;
	recycleValue?: number;
	salvageValue?: number;
	weightKg?: number;
	stackSize?: number;
	imageFilename?: string;
	foundIn?: string;
	craftBench?: string | string[];
	stationLevelRequired?: number;
	recipe?: QtyMap;
	recyclesInto?: QtyMap;
	salvagesInto?: QtyMap;
	recycledFrom?: QtyMap;
	salvagedFrom?: QtyMap;
	repairCost?: QtyMap;
	droppedBy?: DroppedBy[];
	vendors?: Vendor[];
	addedIn?: string;
}

interface QuestReq {
	questName: string;
	quantity: number;
}

interface BenchReq {
	moduleName: string;
	level: number;
	quantity: number;
}

interface ProjectReq {
	projectName: string;
	phase: number;
	quantity: number;
}

interface RequirementRef {
	itemId: string;
	quantity: number;
}

interface Quest {
	name?: LocaleBag;
	requiredItemIds?: RequirementRef[];
	objectives?: LocaleBag[];
}

interface Workbench {
	id: string;
	name?: LocaleBag;
	levels?: { level: number; requirementItemIds?: RequirementRef[] }[];
}

interface Project {
	id: string;
	name?: LocaleBag;
	phases?: { phase: number; requirementItemIds?: RequirementRef[] }[];
}

const RARITY_ORDER = ["Common", "Uncommon", "Rare", "Epic", "Legendary"];
const items = Items as unknown as Item[];
const quests = Quests as unknown as Quest[];
const workbenches = Workbenches as unknown as Workbench[];
const projects = Projects as unknown as Project[];

const itemLookup: Record<string, Item> = {};
const nameToId: Record<string, string> = {};
for (const item of items) {
	itemLookup[item.id] = item;
	const en = item.name?.en;
	if (en) nameToId[en.toLowerCase()] = item.id;
}

const itemTypes = Array.from(new Set(items.map((item) => item.type).filter((type): type is string => Boolean(type)))).sort((a, b) => a.localeCompare(b));

const extraRarities = Array.from(new Set(items.flatMap((item) => (item.rarity && !RARITY_ORDER.includes(item.rarity) ? [item.rarity] : [])))).sort((a, b) => a.localeCompare(b));
const rarityFilters = [...RARITY_ORDER.filter((rarity) => items.some((item) => item.rarity === rarity)), ...extraRarities];

function pushReq<T>(map: Record<string, T[]>, id: string, value: T) {
	if (!map[id]) map[id] = [];
	map[id].push(value);
}

function buildUsage() {
	const questMap: Record<string, QuestReq[]> = {};
	const benchMap: Record<string, BenchReq[]> = {};
	const projectMap: Record<string, ProjectReq[]> = {};
	const benchNames: Record<string, string> = {};

	const patterns = [/^Obtain (\d+) (.+)$/i, /^Get (\d+) (.+) for/i, /^Collect (\d+) (.+)$/i, /^Gather (\d+) (.+)$/i, /^Find (\d+) (.+)$/i];

	for (const quest of quests) {
		const questName = quest.name?.en;
		if (!questName) continue;
		quest.requiredItemIds?.forEach((req) => {
			pushReq(questMap, req.itemId, { questName, quantity: req.quantity });
		});
		quest.objectives?.forEach((locales) => {
			const objText = locales.en;
			if (!objText) return;
			for (const pattern of patterns) {
				const match = objText.match(pattern);
				if (!match) continue;
				const quantity = parseInt(match[1], 10);
				const itemId = nameToId[match[2].trim().toLowerCase()];
				if (itemId && !questMap[itemId]?.some((req) => req.questName === questName)) {
					pushReq(questMap, itemId, { questName, quantity });
				}
				break;
			}
		});
	}

	for (const module of workbenches) {
		const moduleName = module.name?.en || module.id;
		benchNames[module.id] = moduleName;
		module.levels?.forEach((level) => {
			level.requirementItemIds?.forEach((req) => {
				pushReq(benchMap, req.itemId, { moduleName, level: level.level, quantity: req.quantity });
			});
		});
	}

	for (const project of projects) {
		const projectName = project.name?.en || project.id;
		project.phases?.forEach((phase) => {
			phase.requirementItemIds?.forEach((req) => {
				pushReq(projectMap, req.itemId, { projectName, phase: phase.phase, quantity: req.quantity });
			});
		});
	}

	return { questMap, benchMap, projectMap, benchNames };
}

const usage = buildUsage();

function benchLabel(id: string) {
	if (id === "in_raid") return "In raid";
	return usage.benchNames[id] ?? id.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function craftWhere(item: Item) {
	const ids = (Array.isArray(item.craftBench) ? item.craftBench : item.craftBench ? [item.craftBench] : []).filter((id): id is string => typeof id === "string" && id.length > 0);
	if (ids.length === 0) return null;
	return ids
		.map((id) => {
			const name = benchLabel(id);
			return id !== "in_raid" && item.stationLevelRequired ? `${name}, level ${item.stationLevelRequired}` : name;
		})
		.join(" · ");
}

function entriesOf(map: QtyMap | undefined): [string, number][] {
	if (!map) return [];
	return Object.entries(map).filter((entry): entry is [string, number] => typeof entry[1] === "number" && entry[1] > 0);
}

function formatNumber(value: number | undefined) {
	if (value === undefined) return "—";
	return value.toLocaleString("en-US");
}

function formatWeight(kg: number | undefined) {
	if (kg === undefined) return null;
	return `${kg} kg`;
}

function addedLabel(addedIn?: string) {
	if (!addedIn) return null;
	if (addedIn === "base") return "Base game";
	return `Added in ${addedIn}`;
}

function formatRefresh(seconds?: number) {
	if (!seconds) return null;
	if (seconds % 86400 === 0) {
		const days = seconds / 86400;
		return days === 1 ? "Daily" : `${days} days`;
	}
	if (seconds % 3600 === 0) return `${seconds / 3600}h`;
	return `${Math.round(seconds / 60)}m`;
}

function formatCost(cost: QtyMap | undefined) {
	if (!cost) return null;
	const parts = entriesOf(cost).map(([id, qty]) => {
		if (id === "creds") return `${qty.toLocaleString("en-US")} creds`;
		const name = itemLookup[id]?.name.en ?? id.replaceAll("_", " ");
		return `${qty.toLocaleString("en-US")} ${name}`;
	});
	return parts.length ? parts.join(", ") : null;
}

function keepLabel(id: string) {
	const questsForItem = usage.questMap[id]?.length ?? 0;
	const upgrades = usage.benchMap[id]?.length ?? 0;
	const projectsForItem = usage.projectMap[id]?.length ?? 0;
	if (questsForItem) return questsForItem === 1 ? "1 quest" : `${questsForItem} quests`;
	if (upgrades) return upgrades === 1 ? "1 upgrade" : `${upgrades} upgrades`;
	if (projectsForItem) return projectsForItem === 1 ? "1 project" : `${projectsForItem} projects`;
	return null;
}

function sortName(name: string) {
	return name.replace(/^[^a-z0-9]+/i, "");
}

function rarityClass(rarity?: string) {
	const known = ["common", "uncommon", "rare", "epic", "legendary"];
	const key = rarity?.toLowerCase() ?? "";
	return known.includes(key) ? key : "common";
}

function hashId() {
	const id = decodeURIComponent(window.location.hash.replace(/^#/, ""));
	return id && itemLookup[id] ? id : null;
}

function writeHash(id: string | null, mode: "push" | "replace") {
	const base = `${window.location.pathname}${window.location.search}`;
	const url = id ? `${base}#${encodeURIComponent(id)}` : base;
	const current = `${base}${window.location.hash}`;
	if (current === url) return;
	if (mode === "push") history.pushState(null, "", url);
	else history.replaceState(null, "", url);
}

function readPins(): string[] {
	try {
		const raw = sessionStorage.getItem("arc-item-pins");
		if (!raw) return [];
		const parsed = JSON.parse(raw) as unknown;
		if (!Array.isArray(parsed)) return [];
		return parsed.filter((id): id is string => typeof id === "string" && Boolean(itemLookup[id]));
	} catch {
		return [];
	}
}

function useMatch(query: string) {
	const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
	useEffect(() => {
		const media = window.matchMedia(query);
		const onChange = () => setMatches(media.matches);
		onChange();
		media.addEventListener("change", onChange);
		return () => media.removeEventListener("change", onChange);
	}, [query]);
	return matches;
}

function SearchIcon() {
	return (
		<svg className="search-icon" viewBox="0 0 24 24" aria-hidden="true">
			<circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" strokeWidth="1.75" />
			<path d="M16 16.5 20 20.5" fill="none" stroke="currentColor" strokeWidth="1.75" />
		</svg>
	);
}

function CloseIcon() {
	return (
		<svg viewBox="0 0 24 24" aria-hidden="true">
			<path d="M6 6l12 12M18 6 6 18" fill="none" stroke="currentColor" strokeWidth="1.75" />
		</svg>
	);
}

function PlusIcon() {
	return (
		<svg viewBox="0 0 24 24" aria-hidden="true">
			<path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" strokeWidth="1.75" />
		</svg>
	);
}

function CheckIcon() {
	return (
		<svg viewBox="0 0 24 24" aria-hidden="true">
			<path d="M5 12.5 9.5 17 19 7.5" fill="none" stroke="currentColor" strokeWidth="1.75" />
		</svg>
	);
}

function Chevron({ dir }: { dir: "asc" | "desc" | "left" }) {
	const d = dir === "asc" ? "M6 14.5 12 8.5l6 6" : dir === "desc" ? "M6 9.5 12 15.5l6-6" : "M14 6 8 12l6 6";
	return (
		<svg viewBox="0 0 24 24" aria-hidden="true">
			<path d={d} fill="none" stroke="currentColor" strokeWidth="1.75" />
		</svg>
	);
}

function Thumb({ src, alt, className }: { src?: string; alt: string; className?: string }) {
	const [failedSrc, setFailedSrc] = useState<string | null>(null);
	if (!src || failedSrc === src) {
		return <span className={`thumb thumb-empty ${className ?? ""}`} aria-hidden="true" />;
	}
	return <img className={`thumb ${className ?? ""}`} src={src} alt={alt} loading="lazy" decoding="async" onError={() => setFailedSrc(src)} />;
}

function EnemyIcon({ src }: { src?: string }) {
	const [failedSrc, setFailedSrc] = useState<string | null>(null);
	if (!src || failedSrc === src) return null;
	return <img className="enemy-icon" src={src} alt="" width={28} height={28} onError={() => setFailedSrc(src)} />;
}

function RelatedBlock({ title, map, onOpen }: { title: string; map: QtyMap | undefined; onOpen: (id: string) => void }) {
	const entries = entriesOf(map);
	if (entries.length === 0) return null;
	return (
		<section className="block">
			<h3>{title}</h3>
			<div className="chips">
				{entries.map(([id, qty]) => {
					const related = itemLookup[id];
					const name = related?.name.en ?? id.replaceAll("_", " ");
					return (
						<button key={id} type="button" className="chip" onClick={() => onOpen(id)} disabled={!related}>
							<Thumb src={related?.imageFilename} alt="" />
							<span>{name}</span>
							<span className="qty">×{qty}</span>
						</button>
					);
				})}
			</div>
		</section>
	);
}

function bestIndexes(values: (number | undefined)[]) {
	const highest = Math.max(...values.map((value) => value ?? 0));
	if (highest <= 0) return [];
	return values.flatMap((value, index) => (value === highest ? [index] : []));
}

function CompareView({ pinned, onOpen, onUnpin }: { pinned: Item[]; onOpen: (id: string) => void; onUnpin: (id: string) => void }) {
	const rows: { label: string; values: (number | undefined)[]; numeric: boolean }[] = [
		{ label: "Sell", values: pinned.map((item) => item.value), numeric: true },
		{ label: "Recycle", values: pinned.map((item) => item.recycleValue), numeric: true },
		{ label: "Salvage", values: pinned.map((item) => item.salvageValue), numeric: true },
	];

	return (
		<div className="compare">
			<div className="compare-head">
				<h2>Compare</h2>
			</div>
			<div className="compare-scroll">
				<table>
					<caption className="sr-only">Pinned items compared by value, weight, and who needs them</caption>
					<thead>
						<tr>
							<th scope="col">Item</th>
							{pinned.map((item) => (
								<th key={item.id} scope="col">
									<button type="button" className="col-card" onClick={() => onOpen(item.id)}>
										<Thumb src={item.imageFilename} alt="" />
										<span className="col-name">{item.name.en}</span>
									</button>
									<button type="button" className="unpin" onClick={() => onUnpin(item.id)}>
										Unpin
									</button>
								</th>
							))}
						</tr>
					</thead>
					<tbody>
						<tr>
							<th scope="row">Rarity</th>
							{pinned.map((item) => (
								<td key={item.id}>{item.rarity ?? "—"}</td>
							))}
						</tr>
						<tr>
							<th scope="row">Type</th>
							{pinned.map((item) => (
								<td key={item.id}>{item.type ?? "—"}</td>
							))}
						</tr>
						{rows.map((row) => {
							const best = bestIndexes(row.values);
							return (
								<tr key={row.label}>
									<th scope="row">{row.label}</th>
									{row.values.map((value, index) => (
										<td key={pinned[index].id} className={best.includes(index) ? "is-best" : undefined}>
											<span className="money">
												<Currency />
												{formatNumber(value)}
											</span>
											{best.includes(index) && <span className="best">Best</span>}
										</td>
									))}
								</tr>
							);
						})}
						<tr>
							<th scope="row">Weight</th>
							{pinned.map((item) => (
								<td key={item.id}>{formatWeight(item.weightKg) ?? "—"}</td>
							))}
						</tr>
						<tr>
							<th scope="row">Stack</th>
							{pinned.map((item) => (
								<td key={item.id}>{item.stackSize ?? "—"}</td>
							))}
						</tr>
						<tr>
							<th scope="row">Needed</th>
							{pinned.map((item) => (
								<td key={item.id}>{keepLabel(item.id) ?? "—"}</td>
							))}
						</tr>
					</tbody>
				</table>
			</div>
		</div>
	);
}

function RecordView({ item, pinned, onOpen, onTogglePin }: { item: Item; pinned: boolean; onOpen: (id: string) => void; onTogglePin: (id: string) => void }) {
	const highest = Math.max(item.value ?? 0, item.recycleValue ?? 0, item.salvageValue ?? 0);
	const markBest = (value?: number) => highest > 0 && value === highest;
	const facts = [formatWeight(item.weightKg), item.stackSize ? `Stack ${item.stackSize}` : null, item.foundIn ?? null, addedLabel(item.addedIn)].filter((fact): fact is string => Boolean(fact));
	const benchName = craftWhere(item);
	const questReqs = usage.questMap[item.id] ?? [];
	const benchReqs = usage.benchMap[item.id] ?? [];
	const projectReqs = usage.projectMap[item.id] ?? [];
	const dropped = item.droppedBy ? [...item.droppedBy].sort((a, b) => a.name.localeCompare(b.name)) : [];
	const recipe = entriesOf(item.recipe);
	const repair = entriesOf(item.repairCost);

	return (
		<article className="record">
			<div className="record-head">
				<div className="plate">
					<Thumb src={item.imageFilename} alt={item.name.en ?? "Item"} />
				</div>
				<div>
					<h2 id="record-title" className="record-title" tabIndex={-1}>
						{item.name.en}
					</h2>
					<p className="record-meta">{[item.rarity, item.type].filter(Boolean).join(" · ")}</p>
					{item.description?.en && <p className="record-copy">{item.description.en}</p>}
					{facts.length > 0 && (
						<p className="facts">
							{facts.map((fact) => (
								<span key={fact}>{fact}</span>
							))}
						</p>
					)}
					<div className="record-actions">
						<button type="button" className="btn-primary" aria-pressed={pinned} onClick={() => onTogglePin(item.id)}>
							{pinned ? "Unpin" : "Pin to compare"}
						</button>
					</div>
				</div>
			</div>

			<dl className="stats">
				{(
					[
						["Sell", item.value],
						["Recycle", item.recycleValue],
						["Salvage", item.salvageValue],
					] as const
				).map(([label, value]) => (
					<div key={label}>
						<dt>{label}</dt>
						<dd>
							<span className="money">
								<Currency />
								{formatNumber(value)}
							</span>
							{markBest(value) && <span className="best">Best</span>}
						</dd>
					</div>
				))}
			</dl>

			{recipe.length > 0 && (
				<section className="block">
					<h3>Recipe</h3>
					{benchName && <p className="note">{benchName}</p>}
					<div className="chips">
						{recipe.map(([id, qty]) => {
							const related = itemLookup[id];
							const name = related?.name.en ?? id.replaceAll("_", " ");
							return (
								<button key={id} type="button" className="chip" onClick={() => onOpen(id)} disabled={!related}>
									<Thumb src={related?.imageFilename} alt="" />
									<span>{name}</span>
									<span className="qty">×{qty}</span>
								</button>
							);
						})}
					</div>
				</section>
			)}

			<RelatedBlock title="Recycles into" map={item.recyclesInto} onOpen={onOpen} />
			<RelatedBlock title="Salvages into" map={item.salvagesInto} onOpen={onOpen} />
			<RelatedBlock title="Obtained by recycling" map={item.recycledFrom} onOpen={onOpen} />
			<RelatedBlock title="Obtained by salvaging" map={item.salvagedFrom} onOpen={onOpen} />

			{repair.length > 0 && (
				<section className="block">
					<h3>Repair</h3>
					<div className="chips">
						{repair.map(([id, qty]) => {
							const related = itemLookup[id];
							const name = related?.name.en ?? id.replaceAll("_", " ");
							return (
								<button key={id} type="button" className="chip" onClick={() => related ? onOpen(id) : undefined} disabled={!related}>
									<Thumb src={related?.imageFilename} alt="" />
									<span>{name}</span>
									<span className="qty">×{qty}</span>
								</button>
							);
						})}
					</div>
				</section>
			)}

			{dropped.length > 0 && (
				<section className="block">
					<h3>Dropped by</h3>
					<ul className="enemies">
						{dropped.map((enemy) => (
							<li key={enemy.id ?? enemy.name}>
								<EnemyIcon src={enemy.icon} />
								<span>{enemy.name}</span>
							</li>
						))}
					</ul>
				</section>
			)}

			{(questReqs.length > 0 || benchReqs.length > 0 || projectReqs.length > 0) && (
				<section className="block">
					<h3>Used for</h3>
					{questReqs.length > 0 && (
						<>
							<h4>Quests</h4>
							<ul className="reqs">
								{questReqs.map((req, index) => (
									<li key={`${req.questName}-${index}`}>
										<span>{req.questName}</span>
										<span className="qty">×{req.quantity}</span>
									</li>
								))}
							</ul>
						</>
					)}
					{benchReqs.length > 0 && (
						<>
							<h4>Workbench upgrades</h4>
							<ul className="reqs">
								{benchReqs.map((req, index) => (
									<li key={`${req.moduleName}-${req.level}-${index}`}>
										<span>
											{req.moduleName}, level {req.level}
										</span>
										<span className="qty">×{req.quantity}</span>
									</li>
								))}
							</ul>
						</>
					)}
					{projectReqs.length > 0 && (
						<>
							<h4>Projects</h4>
							<ul className="reqs">
								{projectReqs.map((req, index) => (
									<li key={`${req.projectName}-${req.phase}-${index}`}>
										<span>
											{req.projectName}, phase {req.phase}
										</span>
										<span className="qty">×{req.quantity}</span>
									</li>
								))}
							</ul>
						</>
					)}
				</section>
			)}

			{item.vendors && item.vendors.length > 0 && (
				<section className="block">
					<h3>Traders</h3>
					<ul className="vendors">
						{item.vendors.map((vendor, index) => {
							const bits = [vendor.trader, formatCost(vendor.cost), vendor.limit ? `Limit ${vendor.limit}` : null, vendor.requiredLevel ? `Level ${vendor.requiredLevel}` : null, formatRefresh(vendor.refreshSeconds)].filter(
								(bit): bit is string => Boolean(bit),
							);
							return <li key={`${vendor.trader ?? "vendor"}-${index}`}>{bits.join(" · ")}</li>;
						})}
					</ul>
				</section>
			)}
		</article>
	);
}

function App() {
	const mobile = useMatch(MOBILE_MQ);
	const [searchQuery, setSearchQuery] = useState("");
	const [debouncedSearch, setDebouncedSearch] = useState("");
	const [rarityFilter, setRarityFilter] = useState<RarityName | "All" | string>("All");
	const [typeFilter, setTypeFilter] = useState("All");
	const [sortBy, setSortBy] = useState<SortKey>("name");
	const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");
	const [focusedId, setFocusedId] = useState<string | null>(() => hashId());
	const [pinnedIds, setPinnedIds] = useState<string[]>(() => readPins());
	const [compareOpen, setCompareOpen] = useState(false);
	const [cursor, setCursor] = useState(0);
	const searchRef = useRef<HTMLInputElement>(null);
	const stageRef = useRef<HTMLElement>(null);
	const cursorRef = useRef(0);
	const mobileRef = useRef(mobile);
	const compareRef = useRef(compareOpen);
	mobileRef.current = mobile;
	compareRef.current = compareOpen;

	useEffect(() => {
		const timeout = window.setTimeout(() => setDebouncedSearch(searchQuery), 150);
		return () => window.clearTimeout(timeout);
	}, [searchQuery]);

	useEffect(() => {
		sessionStorage.setItem("arc-item-pins", JSON.stringify(pinnedIds));
	}, [pinnedIds]);

	useEffect(() => {
		if (pinnedIds.length < 2 && compareOpen) setCompareOpen(false);
	}, [pinnedIds, compareOpen]);

	useEffect(() => {
		const sync = () => setFocusedId(hashId());
		window.addEventListener("popstate", sync);
		return () => window.removeEventListener("popstate", sync);
	}, []);

	const filteredItems = useMemo(() => {
		const query = debouncedSearch.trim().toLowerCase();
		const result = items.filter((item) => {
			const name = item.name.en?.toLowerCase() ?? "";
			const matchesSearch = name.includes(query);
			const matchesRarity = rarityFilter === "All" || item.rarity === rarityFilter;
			const matchesType = typeFilter === "All" || item.type === typeFilter;
			return matchesSearch && matchesRarity && matchesType;
		});
		const rarityRank = (rarity?: string) => {
			const index = RARITY_ORDER.indexOf(rarity ?? "");
			return index === -1 ? -1 : index;
		};
		result.sort((a, b) => {
			let comparison = 0;
			if (sortBy === "name") comparison = sortName(a.name.en ?? "").localeCompare(sortName(b.name.en ?? ""));
			else if (sortBy === "value") comparison = (a.value ?? 0) - (b.value ?? 0);
			else comparison = rarityRank(a.rarity) - rarityRank(b.rarity);
			if (comparison === 0) comparison = sortName(a.name.en ?? "").localeCompare(sortName(b.name.en ?? ""));
			return sortDirection === "asc" ? comparison : -comparison;
		});
		return result;
	}, [debouncedSearch, rarityFilter, typeFilter, sortBy, sortDirection]);

	const filteredRef = useRef(filteredItems);
	filteredRef.current = filteredItems;

	useEffect(() => {
		cursorRef.current = 0;
		setCursor(0);
	}, [debouncedSearch, rarityFilter, typeFilter]);

	useEffect(() => {
		const index = filteredItems.findIndex((item) => item.id === focusedId);
		if (index >= 0) {
			cursorRef.current = index;
			setCursor(index);
		}
	}, [focusedId, filteredItems]);

	useEffect(() => {
		if (mobile && (focusedId || compareOpen)) return;
		const item = filteredItems[cursor];
		if (!item) return;
		document.getElementById(`row-${item.id}`)?.scrollIntoView({ block: "nearest" });
	}, [cursor, filteredItems, mobile, focusedId, compareOpen]);

	useEffect(() => {
		stageRef.current?.scrollTo({ top: 0 });
	}, [focusedId, compareOpen]);

	useEffect(() => {
		if (mobile || compareOpen) return;
		const filtering = debouncedSearch.trim() !== "" || rarityFilter !== "All" || typeFilter !== "All";
		if (!filtering) return;
		if (focusedId && filteredItems.some((item) => item.id === focusedId)) return;
		const first = filteredItems[0];
		if (!first) {
			setFocusedId(null);
			return;
		}
		setFocusedId(first.id);
		writeHash(first.id, "replace");
	}, [debouncedSearch, rarityFilter, typeFilter, filteredItems, focusedId, mobile, compareOpen]);

	const openItem = (id: string, mode: "push" | "replace", moveFocus = false) => {
		if (!itemLookup[id]) return;
		setFocusedId(id);
		setCompareOpen(false);
		writeHash(id, mode);
		if (moveFocus && mobileRef.current) {
			window.requestAnimationFrame(() => {
				document.getElementById("stage-back")?.focus();
			});
		}
	};
	const openItemRef = useRef(openItem);
	openItemRef.current = openItem;

	useEffect(() => {
		const onKey = (event: KeyboardEvent) => {
			const target = event.target as HTMLElement | null;
			const tag = target?.tagName;
			const typing = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || Boolean(target?.isContentEditable);
			if (event.key === "/" && !typing) {
				event.preventDefault();
				searchRef.current?.focus();
				searchRef.current?.select();
				return;
			}
			if (event.key === "Escape") {
				if (document.activeElement === searchRef.current && searchRef.current?.value) {
					setSearchQuery("");
					return;
				}
				if (compareRef.current) {
					setCompareOpen(false);
					return;
				}
				(document.activeElement as HTMLElement | null)?.blur();
			}
			if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
			const inSearch = document.activeElement === searchRef.current;
			const inCatalog = Boolean(target?.closest(".catalog"));
			if (!inSearch && !inCatalog) return;
			const list = filteredRef.current;
			if (list.length === 0) return;
			event.preventDefault();
			const dir = event.key === "ArrowDown" ? 1 : -1;
			const next = Math.min(list.length - 1, Math.max(0, cursorRef.current + dir));
			cursorRef.current = next;
			setCursor(next);
			const item = list[next];
			if (item && !mobileRef.current && !compareRef.current) openItemRef.current(item.id, "replace");
			document.getElementById(`row-${item.id}`)?.scrollIntoView({ block: "nearest" });
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, []);

	const toggleSort = (field: SortKey) => {
		if (sortBy === field) setSortDirection((dir) => (dir === "asc" ? "desc" : "asc"));
		else {
			setSortBy(field);
			setSortDirection(field === "value" || field === "rarity" ? "desc" : "asc");
		}
	};

	const togglePin = (id: string) => {
		setPinnedIds((prev) => (prev.includes(id) ? prev.filter((pin) => pin !== id) : [...prev, id]));
	};

	const clearFilters = () => {
		setSearchQuery("");
		setDebouncedSearch("");
		setRarityFilter("All");
		setTypeFilter("All");
		searchRef.current?.focus();
	};

	const filtersOn = rarityFilter !== "All" || typeFilter !== "All" || searchQuery.length > 0;
	const focused = focusedId ? itemLookup[focusedId] : undefined;
	const pinnedItems = pinnedIds.map((id) => itemLookup[id]).filter((item): item is Item => Boolean(item));
	const stageActive = Boolean(focused) || compareOpen;
	const reading = mobile && stageActive;
	const countLabel = filteredItems.length === items.length ? `${items.length.toLocaleString("en-US")} items` : `${filteredItems.length.toLocaleString("en-US")} of ${items.length.toLocaleString("en-US")}`;

	const submitSearch = (event: FormEvent) => {
		event.preventDefault();
		const list = filteredRef.current;
		const item = list[cursorRef.current] ?? list[0];
		if (item) openItem(item.id, "push", true);
	};

	const leaveReading = () => {
		if (!mobileRef.current) return;
		setCompareOpen(false);
		setFocusedId(null);
		writeHash(null, "replace");
	};

	const closeStage = () => {
		if (compareOpen) {
			setCompareOpen(false);
			return;
		}
		setFocusedId(null);
		writeHash(null, "push");
	};

	return (
		<div className={reading ? "shell is-reading" : "shell"}>
			<a className="skip" href="#index">
				Skip to items
			</a>
			<header className="mast">
				<div className="brand">
					<img className="logo" src={logo} alt="" width={42} height={42} />
					<h1>Item index</h1>
				</div>
				<form className="search" role="search" onSubmit={submitSearch}>
					<label className="sr-only" htmlFor="item-search">
						Search items
					</label>
					<SearchIcon />
					<input
						id="item-search"
						ref={searchRef}
						type="text"
						placeholder="Search items"
						value={searchQuery}
						autoComplete="off"
						autoCapitalize="off"
						spellCheck={false}
						onChange={(event) => setSearchQuery(event.target.value)}
						onFocus={leaveReading}
						onKeyDown={(event: ReactKeyboardEvent<HTMLInputElement>) => {
							if (event.key === "ArrowDown" || event.key === "ArrowUp") event.preventDefault();
						}}
					/>
					{searchQuery ? (
						<button type="button" className="search-clear" aria-label="Clear search" onClick={() => setSearchQuery("")}>
							<CloseIcon />
						</button>
					) : (
						<kbd aria-hidden="true">/</kbd>
					)}
				</form>
				<div className="mast-links">
					<a className="icon-btn" href="https://github.com/DemiAutomatic/arcraidersitemdb" target="_blank" rel="noopener noreferrer" aria-label="GitHub">
						<Github />
					</a>
					<a className="icon-btn" href="https://ko-fi.com/demiautomatic" target="_blank" rel="noopener noreferrer" aria-label="Support on Ko-fi">
						<Kofi />
					</a>
				</div>
			</header>

			<div className="workspace">
				<aside className="index" id="index">
					<div className="filters">
						<div className="rarity-row" role="group" aria-label="Rarity">
							<button type="button" className="chip-toggle" aria-pressed={rarityFilter === "All"} onClick={() => setRarityFilter("All")}>
								All
							</button>
							{rarityFilters.map((rarity) => (
								<button key={rarity} type="button" className="chip-toggle" aria-pressed={rarityFilter === rarity} onClick={() => setRarityFilter(rarity)}>
									<span className={`pip pip-${rarityClass(rarity)}`} aria-hidden="true" />
									{rarity}
								</button>
							))}
						</div>
						<div className="tool-row">
							<label className="field">
								Type
								<select value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)}>
									<option value="All">All types</option>
									{itemTypes.map((type) => (
										<option key={type} value={type}>
											{type}
										</option>
									))}
								</select>
							</label>
							<div className="sort" role="group" aria-label="Sort">
								{(["name", "value", "rarity"] as const).map((key) => (
									<button key={key} type="button" className="chip-toggle" aria-pressed={sortBy === key} onClick={() => toggleSort(key)}>
										{key === "name" ? "Name" : key === "value" ? "Value" : "Rarity"}
										{sortBy === key && <Chevron dir={sortDirection} />}
									</button>
								))}
							</div>
							<p className="count" aria-live="polite">
								{countLabel}
							</p>
							{filtersOn && (
								<button type="button" className="btn-text" onClick={clearFilters}>
									Clear filters
								</button>
							)}
						</div>
					</div>
					{filteredItems.length === 0 && (
						<div className="no-results">
							<p>Nothing matches these filters.</p>
							<button type="button" className="btn-text" onClick={clearFilters}>
								Clear filters
							</button>
						</div>
					)}
					<ul className="catalog">
						{filteredItems.map((item, index) => {
							const pinned = pinnedIds.includes(item.id);
							const name = item.name.en ?? item.id;
							const meta = [item.rarity, item.type, keepLabel(item.id)].filter(Boolean).join(" · ");
							const open = focusedId === item.id && !compareOpen;
							const className = ["row", open ? "is-open" : "", index === cursor ? "is-cursor" : ""].filter(Boolean).join(" ");
							return (
								<li key={item.id} id={`row-${item.id}`} className={className}>
									<button
										type="button"
										className="row-main"
										aria-current={open ? "true" : undefined}
										onClick={(event) => {
											if (event.shiftKey) {
												togglePin(item.id);
												return;
											}
											openItem(item.id, "push", true);
										}}
									>
										<Thumb src={item.imageFilename} alt="" />
										<span className="row-copy">
											<span className="row-name">{name}</span>
											<span className="row-sub">
												<span className={`pip pip-${rarityClass(item.rarity)}`} aria-hidden="true" />
												<span className="row-meta">{meta}</span>
											</span>
										</span>
										{item.value !== undefined && (
											<span className="row-value">
												<Currency />
												{item.value.toLocaleString("en-US")}
											</span>
										)}
									</button>
									<button type="button" className="pin-btn" aria-pressed={pinned} aria-label={pinned ? `Unpin ${name}` : `Pin ${name} to compare`} onClick={() => togglePin(item.id)}>
										{pinned ? <CheckIcon /> : <PlusIcon />}
									</button>
								</li>
							);
						})}
					</ul>
				</aside>

				<main className="stage" id="stage" ref={stageRef}>
					{stageActive && (
						<button type="button" className="back" id="stage-back" onClick={closeStage}>
							<Chevron dir="left" />
							{compareOpen ? "Close compare" : "Index"}
						</button>
					)}
					{compareOpen ? (
						<CompareView pinned={pinnedItems} onOpen={(id) => openItem(id, "push", true)} onUnpin={togglePin} />
					) : focused ? (
						<RecordView key={focused.id} item={focused} pinned={pinnedIds.includes(focused.id)} onOpen={(id) => openItem(id, "push", true)} onTogglePin={togglePin} />
					) : (
						<div className="empty">
							{filtersOn && filteredItems.length === 0 ? (
								<>
									<h2>No matches</h2>
									<p>Nothing in the index fits this search. Clear the filters, or try a shorter name.</p>
								</>
							) : (
								<>
									<h2>Pick an item</h2>
									<p>Sell, recycle, and salvage values sit next to the recipe, the traders, and every quest or upgrade that asks for it.</p>
									<p>
										Press <kbd>/</kbd> to search. Pin two items when you want them side by side. {items.length.toLocaleString("en-US")} items are in the index.
									</p>
								</>
							)}
						</div>
					)}
				</main>
			</div>

			{pinnedItems.length > 0 && (
				<footer className="tray" aria-label="Pinned items">
					<div className="tray-list">
						{pinnedItems.map((item) => (
							<div key={item.id} className="tray-chip">
								<button type="button" className="tray-open" onClick={() => openItem(item.id, "push", true)}>
									<Thumb src={item.imageFilename} alt="" />
									<span>{item.name.en}</span>
								</button>
								<button type="button" className="tray-x" aria-label={`Unpin ${item.name.en}`} onClick={() => togglePin(item.id)}>
									<CloseIcon />
								</button>
							</div>
						))}
					</div>
					<div className="tray-actions">
						{pinnedItems.length < 2 ? (
							<p className="tray-hint">Pin one more item to compare</p>
						) : (
							<button type="button" className="btn-primary" onClick={() => setCompareOpen((open) => !open)}>
								{compareOpen ? "Close compare" : "Compare"}
							</button>
						)}
						<button
							type="button"
							className="btn-text"
							onClick={() => {
								setPinnedIds([]);
								setCompareOpen(false);
							}}
						>
							Clear pins
						</button>
					</div>
				</footer>
			)}
		</div>
	);
}

export default App;
