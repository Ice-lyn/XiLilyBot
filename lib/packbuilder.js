import fs from 'node:fs';



/**
 * 转发消息构建器，用于拼接 OneBot 合并转发（forward）消息的各个节点
 */
class ForwardMsgBuilder {
    /** @type {Array<{type: 'node', data: object}>} */
    msg = [];
    /**
     * 通过已有消息 ID 添加一个转发节点（直接引用某条已存在的消息）
     * @param {number|string} id - 已存在的消息 ID
     */
    addMsgById(id) {
        this.msg.push({
            type: 'node',
            data: {
                id
            }
        });
    }
    /**
     * 添加一个自定义伪造节点（自定义发送者昵称与 QQ）
     * @param {string} name - 伪造的发送者昵称
     * @param {number|string} uin - 伪造的发送者 QQ 号
     * @param {Array} content - 该节点的内容消息段数组
     */
    addCustomsMsg(name, uin, content) {
        this.msg.push({
            type: 'node',
            data: {
                name,
                uin,
                content
            }
        });
    }
    /**
     * 获取当前已构建的所有转发节点
     * @returns {Array<{type: 'node', data: object}>} 转发节点数组
     */
    getMsg() {
        return this.msg;
    }
}

export default {
    /**
     * 构造图片消息段
     * @param {string|Buffer} file - 图片文件路径或 Buffer 数据；为路径时会自动读取文件
     * @returns {{type: 'image', data: {file: string, subType: number}}} 图片消息段
     */
    img: (file) => {
        if (typeof file === 'string' && fs.existsSync(file))
            file = fs.readFileSync(file);
        if (file instanceof Buffer)
            file = `base64://${file.toString('base64')}`;
        return { type: 'image', data: { file: file, subType: 0 } };
    },

    /**
     * 构造 at 消息段
     * @param {number|string} qid - 目标 QQ 号
     * @returns {{type: 'at', data: {qq: string}}} at 消息段
     */
    at: (qid) => ({
        type: 'at',
        data: { qq: qid.toString() }
    }),

    /**
     * 构造表情消息段
     * @param {number|string} id - 表情 ID
     * @returns {{type: 'face', data: {id: string}}} 表情消息段
     */
    face: (id) => ({
        type: 'face',
        data: { id: id.toString() }
    }),

    /**
     * 构造纯文本消息段
     * @param {string} raw - 文本内容
     * @returns {{type: 'text', data: {text: string}}} 文本消息段
     */
    text: (raw) => ({
        type: 'text',
        data: { text: raw }
    }),

    /**
     * 构造视频消息段
     * @param {number|string} file - 视频文件路径或 URL
     * @returns {{type: 'video', data: {file: string}}} 视频消息段
     */
    video: (file) => ({
        type: 'video',
        data: { file: file.toString() }
    }),

    /**
     * 构造语音消息段
     * @param {number|string} file - 语音文件路径或 URL
     * @returns {{type: 'record', data: {file: string}}} 语音消息段
     */
    record: (file) => ({
        type: 'record',
        data: { file: file.toString() }
    }),

    /**
     * 构造回复消息段
     * @param {number|string} id - 被回复的消息 ID
     * @returns {{type: 'reply', data: {id: string}}} 回复消息段
     */
    reply: (id) => ({
        type: 'reply',
        data: { id: id.toString() }
    }),

    /**
     * 规范化消息输入：将纯字符串转为文本消息段，并保证返回数组
     * @param {string|Array} msg - 单个消息段或消息段数组
     * @returns {Array} 规范化后的消息段数组
     */
    format: (msg) => {
        if (Array.isArray(msg) == false) {
            msg = [msg];
        }
        for (let index in msg) {
            var imsg = msg[index];
            if (typeof imsg == 'string') {
                msg[index] = Builder.text(imsg);
            }
        }
        if (bot.debug) console.log('build msg -->' + JSON.stringify(msg));
        return msg;
    },
    /**
     * 创建转发消息构建器实例
     * @returns {ForwardMsgBuilder} 转发消息构建器
     */
    ForwardMsgBuilder: () => new ForwardMsgBuilder()
}
