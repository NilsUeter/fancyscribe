// Datacards for "Marcher: Empires At War" rosters, styled after the 10th edition
// cards. Only reads shared assets/CSS; no 40k components are imported or changed.
import { Fragment, useEffect, useRef, useState } from "react";
import { ImgEditor } from "../10th/ImgEditor";
import cardBackground from "../assets/cardBackground.png";
import factionBackground from "../assets/factionBackground.png";
import { wavyLine } from "../assets/icons";
import keywordsBackground from "../assets/keywordsBackground.png";
import rangedIcon from "../assets/rangedIcon.png";
import { useIndexedDB } from "../helpers/useIndexedDB";
import { trySettingLocalStorage } from "../helpers/useLocalStorage";

const COST_ORDER = ["Munitions", "Activations", "Supply", "Intel"];

const sortCosts = (costs) =>
	Object.entries(costs ?? {}).sort(
		([a], [b]) =>
			(COST_ORDER.indexOf(a) + 1 || 99) - (COST_ORDER.indexOf(b) + 1 || 99),
	);

const MODEL_STATS = [
	["MV", "Movement Value"],
	["EV", "Evasion Value"],
	["AV", "Armor Value"],
	["HP", "Hit Points"],
	["BB", "Bravery Bonus"],
];

const ACTION_ROWS = [
	["Standard", "Standard Actions"],
	["Free", "Free Actions"],
	["Difficult", "Difficult Actions"],
	["Reactions", "Reactions"],
];

const headerRowStyle = {
	backgroundColor: "var(--primary-color)",
	color: "#fff",
};

export const Roster = ({ roster, onePerPage }) => {
	if (!roster) return null;
	return (
		<div className="relative w-full">
			<Summary roster={roster} onePerPage={onePerPage} />
			{roster.forces.map((force) => (
				<Force key={force.id} force={force} onePerPage={onePerPage} />
			))}
			<ForceRules
				title="Weapon Rules"
				rules={collectWeaponRules(roster)}
				onePerPage={onePerPage}
			/>
		</div>
	);
};

// All weapon rules of the roster, once each. Variants sharing the same text
// (e.g. "Ordnance 2" and "Ordnance 4") are merged into one entry.
const collectWeaponRules = (roster) => {
	const byDescription = new Map();
	for (const force of roster.forces) {
		for (const unit of force.units) {
			for (const rule of unit.weaponRules) {
				const names = byDescription.get(rule.description) ?? new Set();
				names.add(rule.name);
				byDescription.set(rule.description, names);
			}
		}
	}
	return [...byDescription]
		.map(([description, names]) => ({
			name: [...names].sort().join(" / "),
			description,
		}))
		.sort((a, b) => a.name.localeCompare(b.name));
};

const Summary = ({ roster, onePerPage }) => (
	<div
		className={`avoid-page-break mb-8 border-2 border-[var(--primary-color)] ${onePerPage ? "page-break" : ""}`}
		style={{ background: `url(${cardBackground})`, backgroundSize: "cover" }}
	>
		<div
			className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-white"
			style={{
				background: `url(${factionBackground})`,
				backgroundSize: "cover",
			}}
		>
			<div
				className="uppercase"
				style={{
					fontFamily: "ConduitITCStd",
					fontSize: "2em",
					fontWeight: 800,
					lineHeight: 1,
				}}
			>
				{roster.name}
			</div>
			<div className="flex flex-wrap gap-4 text-[1.1em]">
				{sortCosts(roster.costs).map(([name, value]) => (
					<span key={name}>
						<span className="font-bold">{value}</span>
						{roster.costLimits?.[name] ? `/${roster.costLimits[name]}` : ""}{" "}
						{name}
					</span>
				))}
			</div>
		</div>
		<table cellSpacing="0" className="weapons-table w-full">
			{roster.forces
				.filter((force) => force.units.length || force.specializations.length)
				.map((force) => (
					<Fragment key={force.id}>
						<thead>
							<tr style={headerRowStyle}>
								<th className="uppercase" style={{ textAlign: "left" }}>
									{force.name}
								</th>
								<th className="w-[12%]">MUNITIONS</th>
								<th className="w-[12%]">ACTIVATIONS</th>
							</tr>
						</thead>
						<tbody>
							{force.specializations.map((spec, index) => (
								<tr
									key={spec.name}
									className={index === 0 ? "noBorderTop" : ""}
								>
									<td
										className="italic"
										style={{ textAlign: "left" }}
										colSpan={3}
									>
										{spec.categories[0] ? `${spec.categories[0]}: ` : ""}
										{spec.name}
									</td>
								</tr>
							))}
							{force.units.map((unit, index) => (
								<tr
									key={unit.id}
									className={
										index === 0 && !force.specializations.length
											? "noBorderTop"
											: ""
									}
								>
									<td style={{ textAlign: "left" }}>
										{unit.name}
										{unit.attachedTo && (
											<span className="text-[0.85em] opacity-70">
												{" "}
												(attached to {unit.attachedTo})
											</span>
										)}
									</td>
									<td>{unit.costs.Munitions ?? "-"}</td>
									<td>{unit.costs.Activations ?? "-"}</td>
								</tr>
							))}
							<tr className="emptyRow">
								<td colSpan={3} />
							</tr>
						</tbody>
					</Fragment>
				))}
		</table>
	</div>
);

const Force = ({ force, onePerPage }) => {
	const forceRules = [
		...force.rules,
		...force.specializations.flatMap((spec) => spec.rules),
	];
	return (
		<div style={{ display: "contents" }}>
			{force.units.map((unit) => (
				<UnitCard
					key={unit.id}
					unit={unit}
					force={force}
					onePerPage={onePerPage}
				/>
			))}
			{forceRules.length > 0 && (
				<ForceRules
					title={force.specializations.map((s) => s.name).join(", ")}
					rules={forceRules}
					onePerPage={onePerPage}
				/>
			)}
		</div>
	);
};

const UnitCard = ({ unit, force, onePerPage }) => {
	const [hide, setHide] = useState(false);
	// Prefixed so Marcher images and positions never collide with 40k units.
	const [image, setImage] = useIndexedDB(`image_marcher_${unit.name}`);
	const hasImage = Boolean(image && image !== "undefined");
	const composition = unit.composition?.characteristics ?? {};
	const keywords = composition.Keywords ?? unit.categories.join(", ");
	const showModelNames = unit.models.length > 1;
	const visibleStats = MODEL_STATS.filter(([, key]) =>
		unit.models.some((model) => model.characteristics[key]),
	);

	return (
		<div
			className={`avoid-page-break${onePerPage ? " page-break" : ""}${hide ? " print-display-none" : ""}`}
			style={{ fontWeight: 500, marginBottom: 32 }}
		>
			<label className="print-display-none flex select-none items-center justify-end gap-1 pb-0.5">
				<input type="checkbox" onChange={() => setHide(!hide)} />
				<span>Don't print this card.</span>
			</label>

			{/* Header: name, cost and model stats on the dark faction background */}
			<div
				className={hasImage ? "min-h-[15rem]" : ""}
				style={{
					paddingTop: 24,
					paddingBottom: 12,
					backgroundImage: `url(${factionBackground})`,
					backgroundSize: "cover",
					color: "#fff",
					position: "relative",
				}}
			>
				<div
					style={{
						padding: "4px 16px 0",
						position: "relative",
						marginLeft: "1.3rem",
					}}
				>
					<HeaderBand />
					<div
						style={{
							fontFamily: "ConduitITCStd",
							fontSize: "2.5em",
							letterSpacing: ".1px",
							lineHeight: "1",
							fontWeight: 800,
							textTransform: "uppercase",
							zIndex: 1,
							position: "relative",
							display: "flex",
							justifyContent: "space-between",
							alignItems: "center",
							gap: 16,
							marginBottom: 2,
						}}
					>
						<span>
							{unit.name}
							{unit.attachedTo && (
								<span
									className="block normal-case"
									style={{ fontSize: "0.4em", fontWeight: 400 }}
								>
									Attached to {unit.attachedTo}
								</span>
							)}
						</span>
						<span
							className="flex shrink-0 flex-col items-end"
							style={{ textTransform: "initial", fontSize: "1.2rem" }}
						>
							{sortCosts(unit.costs).map(([name, value]) => (
								<span key={name}>
									{value} {value === 1 ? name.replace(/s$/, "") : name}
								</span>
							))}
						</span>
					</div>
					<div className="relative flex flex-col gap-1.5">
						{unit.models.map((model, index) => (
							<div key={model.key} className="flex" style={{ gap: "1.2rem" }}>
								{visibleStats.map(([title, key]) => (
									<Characteristic
										key={title}
										title={title}
										value={model.characteristics[key] || "-"}
										showTitle={index === 0}
									/>
								))}
								{showModelNames && (
									<div
										className="flex items-center text-nowrap uppercase"
										style={{
											marginTop: index === 0 ? 16 : 0,
											marginLeft: "-0.45rem",
											textShadow: "0px 0px 5px rgb(0 0 0)",
											letterSpacing: "-0.2px",
											fontSize: "1.05em",
										}}
									>
										{model.count > 1 ? `${model.count}x ` : ""}
										{model.name}
									</div>
								)}
							</div>
						))}
					</div>
				</div>
				<UnitImage
					name={unit.name}
					image={image}
					setImage={setImage}
					hasImage={hasImage}
				/>
			</div>

			{/* Body */}
			<div
				className="flex border-b-2 border-t-0 border-[var(--primary-color)] sm:border-l-2 sm:border-r-2"
				style={{
					background: `url(${cardBackground})`,
					backgroundSize: "cover",
				}}
			>
				<div
					className="flex-[1.2] pt-5"
					style={{
						borderRight: "2px solid var(--primary-color)",
						position: "relative",
						paddingBottom: 40,
					}}
				>
					<table cellSpacing="0" className="weapons-table w-full">
						<WeaponsTable weapons={unit.weapons} />
						{unit.actionLists.map((list) => (
							<ActionList key={list.name} list={list} />
						))}
						<CompositionTable composition={composition} unit={unit} />
						{unit.otherProfiles.map((profile) => (
							<GenericProfile
								key={profile.typeName + profile.name}
								profile={profile}
							/>
						))}
					</table>
					<Keywords keywords={keywords} />
				</div>
				<div className="relative max-w-[400px] flex-1 p-1 pb-[50px] pt-5 sm:p-2 sm:pb-[50px] sm:pt-5 md:p-[20px] md:pb-[50px] md:pt-5 print:p-[20px] print:pb-[50px]">
					<SectionHeader>SPECIAL RULES</SectionHeader>
					<RuleTexts rules={unit.rules} />
					<ForceBar force={force} />
				</div>
			</div>
		</div>
	);
};

const HeaderBand = () => (
	<div
		style={{
			position: "absolute",
			left: 0,
			top: 0,
			width: "100%",
			display: "flex",
		}}
	>
		<div
			style={{
				backgroundColor: "var(--primary-color-transparent)",
				height: 80,
				minWidth: "33%",
			}}
		/>
		<div style={{ height: 80, display: "flex", flexDirection: "column" }}>
			<div
				style={{
					backgroundColor: "var(--primary-color-transparent)",
					height: 40,
				}}
			/>
			{wavyLine}
		</div>
		<div
			style={{
				flex: "10",
				backgroundColor: "var(--primary-color-transparent)",
				height: 40,
			}}
		/>
	</div>
);

const isMeleeWeapon = (weapon) => {
	const { "Range Value": range = "", Keywords: keywords = "" } =
		weapon.characteristics;
	return range.trim() === "E" || /\bmelee\b/i.test(keywords);
};

const WeaponsTable = ({ weapons }) => {
	if (!weapons.length) return null;
	const sorted = [
		...weapons.filter((w) => !isMeleeWeapon(w)),
		...weapons.filter(isMeleeWeapon),
	];
	return (
		<>
			<thead>
				<tr style={headerRowStyle}>
					<th className="w-[2em]">
						<div className="flex min-w-[.7em] justify-center">
							<img src={rangedIcon} alt="" />
						</div>
					</th>
					<th style={{ textAlign: "left" }}>WEAPONS</th>
					<th className="w-[5%]">RANGE</th>
					<th className="w-[5%]">HITS</th>
					<th className="w-[5%]">AP</th>
					<th className="w-[5%]">DMG</th>
				</tr>
			</thead>
			<tbody>
				{sorted.map((weapon, index) => {
					const c = weapon.characteristics;
					const rowClass = index % 2 ? "rowOtherColor" : "";
					const specialRules = c["Special Rules"];
					return (
						<Fragment key={weapon.key}>
							<tr className={`${rowClass} ${index === 0 ? "noBorderTop" : ""}`}>
								<td style={{ borderTop: "none" }} />
								<td style={{ textAlign: "left", lineHeight: 1.05 }}>
									{weapon.count > 1 && `${weapon.count}x `}
									{weapon.name}
									{c.Keywords && (
										<span
											className="ml-1 uppercase"
											style={{
												fontSize: ".75em",
												fontWeight: 700,
												color: "var(--primary-color)",
											}}
										>
											[{c.Keywords}]
										</span>
									)}
								</td>
								<td className="whitespace-nowrap align-middle">
									{c["Range Value"] || "-"}
								</td>
								<td className="whitespace-nowrap align-middle">
									{c["Hits Value"] || "-"}
								</td>
								<td className="align-middle">
									{c["Armor Penetration Value"] || "-"}
								</td>
								<td className="whitespace-nowrap align-middle">
									{c["Damage Value"] || "-"}
								</td>
							</tr>
							{specialRules && specialRules !== "-" && (
								<tr className={`${rowClass} noBorderTop`}>
									<td style={{ borderTop: "none" }} />
									<td
										colSpan={5}
										style={{
											textAlign: "left",
											fontSize: "0.85em",
											paddingTop: 0,
											paddingBottom: 1,
											fontWeight: 700,
											color: "var(--primary-color)",
											textTransform: "uppercase",
										}}
									>
										{specialRules}
									</td>
								</tr>
							)}
						</Fragment>
					);
				})}
				<tr className="emptyRow">
					<td style={{ borderTop: "none" }} />
					<td colSpan={5} />
				</tr>
			</tbody>
		</>
	);
};

const ActionList = ({ list }) => (
	<>
		<thead>
			<tr style={headerRowStyle}>
				<th />
				<th colSpan={5} className="uppercase" style={{ textAlign: "left" }}>
					{list.name}
				</th>
			</tr>
		</thead>
		<tbody>
			{ACTION_ROWS.filter(([, key]) => list.characteristics[key]).map(
				([label, key], index) => (
					<tr key={key} className={index === 0 ? "noBorderTop" : ""}>
						<td style={{ borderTop: "none" }} />
						<td colSpan={5} style={{ textAlign: "left" }}>
							<span className="font-bold uppercase">{label}: </span>
							{list.characteristics[key]}
						</td>
					</tr>
				),
			)}
			<tr className="emptyRow">
				<td style={{ borderTop: "none" }} />
				<td colSpan={5} />
			</tr>
		</tbody>
	</>
);

const CompositionTable = ({ composition, unit }) => {
	const rows = [
		["Composition", composition.Composition],
		["Base Size", composition["Base Size"]],
		["Upgrade Slots", composition["Upgrade Slots"]],
		["Max in Platoon", composition["Maximum Number in Platoon"]],
		[
			"Upgrades",
			unit.upgrades
				.map((u) => (u.count > 1 ? `${u.count}x ${u.name}` : u.name))
				.join(", "),
		],
	].filter(([, value]) => value);
	if (!rows.length) return null;
	return (
		<>
			<thead>
				<tr style={headerRowStyle}>
					<th />
					<th colSpan={5} className="uppercase" style={{ textAlign: "left" }}>
						Unit Composition
					</th>
				</tr>
			</thead>
			<tbody style={{ fontSize: "0.85em" }}>
				{rows.map(([label, value], index) => (
					<tr key={label} className={index === 0 ? "noBorderTop" : ""}>
						<td style={{ borderTop: "none" }} />
						<td colSpan={5} style={{ textAlign: "left" }}>
							<span className="font-bold">{label}: </span>
							{value}
						</td>
					</tr>
				))}
			</tbody>
		</>
	);
};

// Fallback for the rarer profile types (Reaction, Fortification, Elan Bonuses, ...).
const GenericProfile = ({ profile }) => (
	<>
		<thead>
			<tr style={headerRowStyle}>
				<th />
				<th colSpan={5} className="uppercase" style={{ textAlign: "left" }}>
					{profile.typeName}: {profile.name}
				</th>
			</tr>
		</thead>
		<tbody style={{ fontSize: "0.9em" }}>
			{Object.entries(profile.characteristics)
				.filter(([, value]) => value)
				.map(([name, value], index) => (
					<tr key={name} className={index === 0 ? "noBorderTop" : ""}>
						<td style={{ borderTop: "none" }} />
						<td
							colSpan={5}
							className="whitespace-pre-line"
							style={{ textAlign: "left" }}
						>
							<span className="font-bold">{name}: </span>
							{value}
						</td>
					</tr>
				))}
		</tbody>
	</>
);

const SectionHeader = ({ children, className = "" }) => (
	<div
		className={className}
		style={{
			fontSize: "1.1em",
			padding: "1px 6px",
			backgroundColor: "var(--primary-color)",
			color: "#fff",
			fontWeight: 600,
			minHeight: 27,
			display: "flex",
			alignItems: "center",
		}}
	>
		{children}
	</div>
);

const RuleTexts = ({ rules }) => {
	if (!rules.length) return null;
	return (
		<div
			className="flex flex-col gap-2"
			style={{
				padding: "4px 2px",
				borderBottom: "1px dotted rgb(158, 159, 161)",
			}}
		>
			{rules.map((rule) => (
				<div key={rule.name} style={{ fontSize: ".8em", lineHeight: 1.4 }}>
					<span style={{ fontWeight: 700 }}>{rule.name}</span>
					{rule.description && (
						<>
							: <span className="whitespace-pre-line">{rule.description}</span>
						</>
					)}
				</div>
			))}
		</div>
	);
};

const Characteristic = ({ title, value, showTitle }) => (
	<div className="flex flex-col items-center">
		{showTitle && (
			<div style={{ fontSize: ".9em", fontWeight: 800 }}>{title}</div>
		)}
		<FancyBox>{value}</FancyBox>
	</div>
);

const FancyBox = ({ children }) => (
	<div
		style={{
			color: "var(--primary-color)",
			padding: 2,
			background: "var(--primary-color)",
			clipPath:
				"polygon(12% 0, 100% 0, 100% 20%, 100% 88%, 88% 100%, 20% 100%, 0 100%, 0 12%)",
		}}
	>
		<div
			style={{
				minWidth: "3rem",
				minHeight: "3rem",
				display: "flex",
				alignItems: "center",
				justifyContent: "center",
				background: "#E8EDE7",
				clipPath:
					"polygon(10% 0, 100% 0, 100% 20%, 100% 90%, 90% 100%, 20% 100%, 0 100%, 0 10%)",
				padding: "3px 4px",
				fontSize: "1.6em",
				fontWeight: 800,
				whiteSpace: "nowrap",
			}}
		>
			{children}
		</div>
	</div>
);

const Keywords = ({ keywords }) => (
	<div
		style={{
			position: "absolute",
			right: -2,
			bottom: -16,
			padding: "0 8px",
			display: "flex",
			alignItems: "center",
			border: "2px solid var(--primary-color)",
			width: "calc(100% - 0.9rem)",
			background: `url(${keywordsBackground})`,
			backgroundSize: "cover",
			minHeight: 54,
			gap: 3,
		}}
	>
		<span className="font-normal">KEYWORDS:</span>
		<span
			className="uppercase"
			style={{
				fontSize: keywords.length > 70 ? ".8em" : "1em",
				fontWeight: 800,
			}}
		>
			{keywords}
		</span>
	</div>
);

const ForceBar = ({ force }) => (
	<div
		style={{
			position: "absolute",
			left: 0,
			bottom: -16,
			padding: "0 8px",
			display: "flex",
			justifyContent: "center",
			flexDirection: "column",
			background: `url(${factionBackground})`,
			color: "#fff",
			border: "2px solid var(--primary-color)",
			borderLeft: "none",
			width: "calc(100% - 0.9rem)",
			backgroundSize: "contain",
			minHeight: 54,
		}}
	>
		<span className="font-normal" style={{ fontSize: ".9em", lineHeight: 1.3 }}>
			{force.catalog.toUpperCase()}
		</span>
		<span className="uppercase" style={{ fontSize: ".9em", fontWeight: 600 }}>
			{force.name}
		</span>
	</div>
);

const ForceRules = ({ title, rules, onePerPage }) => {
	const [hide, setHide] = useState(false);
	return (
		<div
			className={
				(onePerPage ? "page-break" : "") + (hide ? " print-display-none" : "")
			}
		>
			<label className="print-display-none flex items-center justify-end gap-1 pb-0.5">
				<input type="checkbox" checked={hide} onChange={() => setHide(!hide)} />
				<span>Don't print this card.</span>
			</label>
			<div
				className="flex flex-col gap-2"
				style={{
					padding: "var(--size-20)",
					border: "2px solid var(--primary-color)",
					marginBottom: 32,
					background: `url(${cardBackground})`,
					backgroundSize: "cover",
				}}
			>
				{title && (
					<div
						className="uppercase"
						style={{
							fontFamily: "ConduitITCStd",
							fontSize: "1.6em",
							fontWeight: 800,
							color: "var(--primary-color)",
						}}
					>
						{title}
					</div>
				)}
				{rules.map((rule) => (
					<div key={rule.name} style={{ lineHeight: 1.4 }}>
						<span style={{ fontWeight: 700 }}>{rule.name}:</span>{" "}
						<span className="whitespace-pre-line">{rule.description}</span>
					</div>
				))}
			</div>
		</div>
	);
};

const removeWhiteBackground = (imageSrc) =>
	new Promise((resolve) => {
		const img = new Image();
		img.crossOrigin = "Anonymous";
		img.src = imageSrc;
		img.onload = () => {
			const canvas = document.createElement("canvas");
			const ctx = canvas.getContext("2d");
			canvas.width = img.width;
			canvas.height = img.height;
			ctx.drawImage(img, 0, 0);
			const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
			const { data } = imageData;
			for (let i = 0; i < data.length; i += 4) {
				if (data[i] > 240 && data[i + 1] > 240 && data[i + 2] > 240) {
					data[i + 3] = 0;
				}
			}
			ctx.putImageData(imageData, 0, 0);
			resolve(canvas.toDataURL());
		};
	});

const imageButtonClass =
	"button print-display-none border-none bg-[#f0f0f0e6] hover:bg-[#f0f0f0]";
const imageButtonStyle = { padding: "1px 4px", fontSize: "0.8rem" };

const UnitImage = ({ name, image, setImage, hasImage }) => {
	const [bgRemoved, setBgRemoved] = useState(false);
	const uploadRef = useRef();
	const editorName = `marcher_${name}`;

	useEffect(() => {
		// Safari refuses all files when the accept attribute lists extensions.
		if (
			navigator.userAgent.match(/AppleWebKit.*Safari/) &&
			!navigator.userAgent.includes("Chrome")
		) {
			uploadRef.current?.removeAttribute("accept");
		}
	}, []);

	return (
		<div
			style={{
				position: "absolute",
				right: 0,
				top: 0,
				height: "100%",
				width: "60%",
				zIndex: 100,
				overflow: "hidden",
			}}
		>
			{hasImage && <ImgEditor image={image} name={editorName} />}
			<div className="absolute right-[1px] top-[3px] flex items-center gap-1.5">
				{hasImage && !bgRemoved && (
					<button
						type="button"
						className={imageButtonClass}
						style={imageButtonStyle}
						onClick={async () => {
							uploadRef.current.value = "";
							setImage(await removeWhiteBackground(image));
							setBgRemoved(true);
						}}
						title="Very basic background removal. Use a proper online tool for better results."
					>
						Remove white from image
					</button>
				)}
				{!hasImage && (
					<a
						className={`${imageButtonClass} hover:text-[#111113]`}
						style={imageButtonStyle}
						href={`https://www.google.com/search?udm=2&q=${encodeURIComponent(`${name} Marcher Empires at War miniature`)}`}
						target="_blank"
						rel="noreferrer"
					>
						Search for image
					</a>
				)}
				<label className={imageButtonClass} style={imageButtonStyle}>
					<input
						ref={uploadRef}
						type="file"
						className="print-display-none"
						accept=".jpg,.png,.jpeg,.gif,.bmp,.tif,.tiff,.webp,.svg,.jfif,.pjpeg,.pjp,.avif,.apng"
						style={{ display: "none" }}
						onChange={(e) => {
							const file = e.target.files?.[0];
							if (!file) return;
							const reader = new FileReader();
							reader.onload = (ev) => {
								setImage(ev.target.result);
								setBgRemoved(false);
								trySettingLocalStorage(`positionX_${editorName}`, 0, () => {});
								trySettingLocalStorage(`positionY_${editorName}`, 0, () => {});
							};
							reader.readAsDataURL(file);
						}}
					/>
					{hasImage ? "Change image" : "Upload image"}
				</label>
				{hasImage && (
					<button
						type="button"
						className={imageButtonClass}
						style={imageButtonStyle}
						onClick={() => {
							setImage(undefined);
							setBgRemoved(false);
						}}
					>
						Clear image
					</button>
				)}
			</div>
		</div>
	);
};
