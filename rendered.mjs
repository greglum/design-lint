// This function also runs in a browser via CDP. Keep its dependencies inside the function.
export function collectRenderedUsage(root, { labels, regions }) {
	const visible = (element) =>
		element.checkVisibility({
			visibilityProperty: true,
			opacityProperty: true,
			contentVisibilityAuto: true,
		})
	const label = (element) => element.innerText.trim().replace(/\s+/gu, ' ')
	const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
	const violations = []
	let measuredRegions = 0
	let measuredLabels = 0

	for (const { selector, max } of labels) {
		for (const element of root.querySelectorAll(selector)) {
			if (!visible(element)) continue
			const text = label(element)
			if (!text) continue
			measuredLabels += 1
			const length = Array.from(segmenter.segment(text)).length
			const exceedsLimit = length >= max
			if (exceedsLimit) violations.push({ rule: 'max-label-length', text, length, max })
		}
	}

	const boundaries = regions.map(({ selector }) => selector).join(',')
	for (const { name, selector, primary, max } of regions) {
		for (const region of root.querySelectorAll(selector)) {
			if (!visible(region)) continue
			measuredRegions += 1
			const actions = Array.from(region.querySelectorAll(primary))
				.filter((element) => element.closest(boundaries) === region && visible(element))
				.map(
					(element) =>
						label(element) || element.getAttribute('aria-label') || '<unlabelled action>',
				)
			if (actions.length > max) {
				violations.push({ rule: 'max-primary-actions', region: name, actions, max })
			}
		}
	}

	return { measuredLabels, measuredRegions, violations }
}
