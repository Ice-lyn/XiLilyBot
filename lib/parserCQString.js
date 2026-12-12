export default {
    /**
     * 将包含老式 CQ 码的纯字符串解析为 OneBot v11 标准对象数组
     */
    parse(text) {
        if (!text) return [];
        const result = [];
        const pattern = /\[CQ:([^,\]]+)(?:,([^\]]+))?\]/g;
        let lastIndex = 0;
        let match;

        while ((match = pattern.exec(text)) !== null) {
            if (match.index > lastIndex) {
                result.push({
                    type: 'text',
                    data: { text: text.slice(lastIndex, match.index) }
                });
            }
            const data = {};
            if (match[2]) {
                for (const pair of match[2].split(',')) {
                    const [key, value] = pair.split('=');
                    if (key && value) {
                        data[key] = value
                            .replace(/&#44;/g, ',')
                            .replace(/&amp;/g, '&')
                            .replace(/&#91;/g, '[')
                            .replace(/&#93;/g, ']');
                    }
                }
            }
            result.push({ type: match[1], data });
            lastIndex = pattern.lastIndex;
        }

        if (lastIndex < text.length) {
            result.push({ type: 'text', data: { text: text.slice(lastIndex) } });
        }
        return result;
    },

    /**
     * 将 OneBot v11 的对象数组序列化回纯字符串格式
     */
    stringify(segments) {
        if (!Array.isArray(segments)) return segments;

        return segments.map(seg => {
            if (seg.type === 'text') {
                // 文本内的特殊字符需要转义
                return (seg.data.text || '')
                    .replace(/&/g, '&amp;')
                    .replace(/\[/g, '&#91;')
                    .replace(/\]/g, '&#93;');
            } else {
                let cqStr = `[CQ:${seg.type}`;
                for (let key in seg.data) {
                    const val = String(seg.data[key])
                        .replace(/&/g, '&amp;')
                        .replace(/\[/g, '&#91;')
                        .replace(/\]/g, '&#93;')
                        .replace(/,/g, '&#44;');
                    cqStr += `,${key}=${val}`;
                }
                cqStr += ']';
                return cqStr;
            }
        }).join('');
    }
};
