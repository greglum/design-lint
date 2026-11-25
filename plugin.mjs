const UNKNOWN = Symbol('unknown JSX value')
const characters = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
const inertTags = new Set(['script', 'style', 'template', 'noscript'])

function componentId(sourceCode, element) {
	const { name } = element
	const binding = name.type === 'JSXMemberExpression' ? name.object : name
	if (binding.type !== 'JSXIdentifier') return undefined

	for (let scope = sourceCode.getScope(element); scope; scope = scope.upper) {
		const variable = scope.set.get(binding.name)
		if (!variable) continue

		const definition = variable.defs[0]
		if (definition?.type !== 'ImportBinding') return undefined

		const { node, parent } = definition
		const source = parent.source.value
		if (name.type === 'JSXMemberExpression') {
			if (node.type === 'ImportNamespaceSpecifier') return `${source}#${name.property.name}`
		} else if (node.type === 'ImportSpecifier') {
			return `${source}#${node.imported.name ?? node.imported.value}`
		} else if (node.type === 'ImportDefaultSpecifier') {
			return `${source}#default`
		}
		return undefined
	}
}

function prop(element, name, fallback) {
	let value = fallback
	for (const attribute of element.attributes) {
		if (attribute.type === 'JSXSpreadAttribute') {
			value = UNKNOWN
		} else if (attribute.name.name === name) {
			value =
				attribute.value?.type === 'JSXExpressionContainer'
					? attribute.value.expression
					: (attribute.value ?? true)
		}
	}
	return value
}

function slotContents(node, slot) {
	if (slot === 'children' && node.children.length > 0) return node.children
	const content = prop(node.openingElement, slot, undefined)
	return content && content !== UNKNOWN ? [content] : []
}

function text(node) {
	if (node.type === 'JSXText') {
		// Parsers disagree on whether JSXText.value is entity-decoded. Leave this text to the browser.
		if (/&(?:#[0-9]+|#x[0-9a-f]+|[a-z][a-z0-9]*);/iu.test(node.raw ?? node.value)) return ''
		// React trims indentation across hard line breaks and joins the remaining lines.
		const lines = node.value.replaceAll('\t', ' ').split(/\r\n|\n|\r/u)
		return lines
			.map((line, index) => {
				const left = index === 0 ? line : line.trimStart()
				return index === lines.length - 1 ? left : left.trimEnd()
			})
			.filter(Boolean)
			.join(' ')
	}
	if (node.type === 'JSXExpressionContainer') return text(node.expression)
	if (node.type === 'JSXFragment') return node.children.map(text).join('')
	if (node.type === 'Literal' && typeof node.value === 'string') return node.value
	if (node.type === 'TemplateLiteral' && node.expressions.length === 0) {
		return node.quasis[0].value.cooked ?? ''
	}
	return ''
}

function countActions(node, sourceCode, region, actions) {
	if (node.type === 'JSXExpressionContainer')
		return countActions(node.expression, sourceCode, region, actions)
	if (node.type !== 'JSXElement' && node.type !== 'JSXFragment') return 0

	if (node.type === 'JSXElement') {
		const { openingElement } = node
		const hidden = prop(openingElement, 'hidden', undefined)
		if (hidden !== undefined && hidden?.value !== false && hidden?.value !== null) return 0
		const id = componentId(sourceCode, openingElement)
		if (region.actions.includes(id)) {
			const { variantProp, primaryVariant, defaultVariant } = actions[id]
			const variant = prop(openingElement, variantProp, undefined)
			return Number((variant === undefined ? defaultVariant : variant?.value) === primaryVariant)
		}
		// JSX handed to a component can be omitted or rendered in a separate region.
		if (
			openingElement.name.type !== 'JSXIdentifier' ||
			!/^[a-z][a-z0-9]*$/u.test(openingElement.name.name) ||
			inertTags.has(openingElement.name.name)
		)
			return 0
	}

	return node.children.reduce(
		(total, child) => total + countActions(child, sourceCode, region, actions),
		0,
	)
}

export function createDesignLint({ labels = {}, actions = {}, regions = {} } = {}) {
	for (const [id, { max }] of [...Object.entries(labels), ...Object.entries(regions)]) {
		if (!Number.isSafeInteger(max) || max < 0) {
			throw new TypeError(`${id}: max must be a nonnegative integer`)
		}
	}
	for (const [id, region] of Object.entries(regions)) {
		for (const action of region.actions) {
			if (!Object.hasOwn(actions, action)) {
				throw new TypeError(`${id}: no action contract for ${action}`)
			}
		}
	}
	return {
		meta: { name: 'design-usage' },
		rules: {
			'max-label-length': {
				meta: {
					type: 'suggestion',
					schema: [],
					messages: {
						longLabel:
							'{{component}} label has {{length}} characters (maximum {{max}}). Shorten the action label.',
					},
				},
				create(context) {
					return {
						JSXElement(node) {
							const id = componentId(context.sourceCode, node.openingElement)
							const policy = labels[id]
							if (!policy) return
							const label = slotContents(node, 'children')
								.map(text)
								.join('')
								.trim()
								.replace(/\s+/gu, ' ')
							const length = Array.from(characters.segment(label)).length
							if (length > policy.max) {
								context.report({
									node: node.openingElement.name,
									messageId: 'longLabel',
									data: { component: id.split('#').at(-1), length, max: policy.max },
								})
							}
						},
					}
				},
			},
			'max-primary-actions': {
				meta: {
					type: 'suggestion',
					schema: [],
					messages: {
						tooMany:
							'{{component}} has {{count}} primary actions (maximum {{max}}). Keep the main action primary and use {{alternative}} for the others.',
					},
				},
				create(context) {
					return {
						JSXElement(node) {
							const id = componentId(context.sourceCode, node.openingElement)
							const region = regions[id]
							if (!region) return
							const count = slotContents(node, region.slot).reduce(
								(total, child) => total + countActions(child, context.sourceCode, region, actions),
								0,
							)
							if (count > region.max) {
								context.report({
									node: node.openingElement.name,
									messageId: 'tooMany',
									data: {
										component: id.split('#').at(-1),
										count,
										max: region.max,
										alternative: region.alternative ?? 'a secondary action style',
									},
								})
							}
						},
					}
				},
			},
		},
	}
}
