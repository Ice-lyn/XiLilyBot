import { EventEmitter } from 'node:events';
import WebSocket from 'ws';

const pendingRequests = new Map();

/**
 * NapCat/OneBot WebSocket 客户端。
 *
 * 使用全局的 `bot`、`msgbuilder` 和实例方法发送消息及处理平台事件。
 * @extends EventEmitter
 * @emits OneBotClient#online
 * @emits OneBotClient#offline
 */
export default class OneBotClient extends EventEmitter {
    /**
     * @param {Object} connection 连接配置。
     * @param {string} connection.url NapCat WebSocket 地址。
     * @param {string} [connection.token=''] Bearer 鉴权令牌。
     * @param {boolean} [connection.reconnect=false] 是否在断线后自动重连。
     */
    constructor(connection) {
        super();
        this.connection = connection;
        this.socket = null;
        this.reconnectTimer = null;
    }

    /**
     * 建立或保持 NapCat WebSocket 连接。
     *
     * 已处于连接中或已连接状态时不会重复创建连接。
     * @returns {void}
     * @fires OneBotClient#online
     * @fires OneBotClient#offline
     */
    connect() {
        if (this.socket && [WebSocket.CONNECTING, WebSocket.OPEN].includes(this.socket.readyState)) return;

        this.socket = new WebSocket(this.connection.url, {
            headers: { Authorization: `Bearer ${this.connection.token}` }
        });
        this.socket.on('open', () => {
            console.log('已连接到 NapCat');
            this.emit('online');
            bot.emit('core.ready');
        });
        this.socket.on('message', data => this.handleMessage(data));
        this.socket.on('error', error => console.error('WebSocket 连接错误:', error.message));
        this.socket.on('close', () => {
            console.warn('连接断开');
            this.emit('offline');
            if (this.connection.reconnect) {
                clearTimeout(this.reconnectTimer);
                this.reconnectTimer = setTimeout(() => this.connect(), 3000);
            }
        });
    }

    /**
     * 解析并分发收到的 OneBot 消息。
     * @param {Buffer|string|ArrayBuffer|Buffer[]} data WebSocket 原始消息数据。
     * @returns {void}
     */
    handleMessage(data) {
        let pack;
        try {
            pack = JSON.parse(data.toString());
        } catch (error) {
            console.error('无法解析 OneBot WebSocket 消息:', error.message);
            return;
        }

        if (bot.debug)
            console.warn("WS-Recv <--", pack);

        
        if (pack.echo) {
            const pending = pendingRequests.get(pack.echo);
            if (!pending) return;
            clearTimeout(pending.timer);
            pending.resolve(pack);
            pendingRequests.delete(pack.echo);
        }

        bot.emit('gocq.pack', pack);
        if (pack.echo !== undefined) bot.emit(`packid_${pack.echo}`, pack.data);
        if (pack.post_type !== 'message') return;

        pack.raw_message = (pack.raw_message || '')
            .replaceAll('&#91;', '[')
            .replaceAll('&#93;', ']')
            .replaceAll('&#44;', ',')
            .replaceAll('&amp;', '&');
        const reply = (message, quote = false) => {
            const segments = msgbuilder.format(message);
            if (quote) segments.unshift(msgbuilder.reply(pack.message_id));
            return pack.message_type === 'group'
                ? this.sendGroupMsg(pack.group_id, segments)
                : this.sendPrivateMsg(pack.user_id, segments);
        };
        bot.emit(`${pack.post_type}.${pack.message_type}.${pack.sub_type}`, pack, reply);
    }

    /**
     * 直接向已建立的 WebSocket 发送数据包。
     * @param {Object|string} pack 要发送的对象或 JSON 字符串。
     * @throws {Error} WebSocket 尚未连接时抛出错误。
     * @returns {void}
     */
    sendWSPack(pack) {
        if (!this.socket || this.socket.readyState !== WebSocket.OPEN)
            throw new Error('OneBot WebSocket 尚未连接');
        if (bot.debug)
            console.warn("WS-Send -->", pack);
        this.socket.send(typeof pack === 'string' ? pack : JSON.stringify(pack));
    }

    /**
     * 发送 OneBot API 请求并等待响应。
     * @param {string} action OneBot API action 名称。
     * @param {Object} [params={}] API 参数。
     * @param {number} [timeout=10000] 等待响应的毫秒数。
     * @returns {Promise<Object>} API 响应中的 `data` 字段。
     * @throws {Error} 请求超时或 WebSocket 未连接时拒绝请求。
     */
    request(action, params, timeout = 10000) {
        const echo = `${Date.now()}_${Math.random().toString(36).slice(2)}`;
        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
                if (pendingRequests.get(echoId)) {
                    pendingRequests.delete(echoId);
                    reject(new Error(`${action} 请求超时`));
                }
            }, timeout);

            pendingRequests.set(echo, { resolve, reject, timer });
            this.sendWSPack({
                action: action,
                echo: echo,
                params: params
            });
        });
    }

    /**
     * 向指定群发送消息。
     * @param {number|string} groupId 群号。
     * @param {Object|string|Array} message 消息内容；会由 `msgbuilder.format` 格式化。
     * @returns {Promise<Object>} `send_msg` API 响应。
     */
    sendGroupMsg(groupId, message) {
        const segments = msgbuilder.format(message);
        return this.request('send_msg', { group_id: groupId, message_type: 'group', message: segments });
    }

    /**
     * 向指定用户发送私聊消息。
     * @param {number|string} userId 用户 QQ号。
     * @param {Object|string|Array} message 消息内容；会由 `msgbuilder.format` 格式化。
     * @returns {Promise<Object>} `send_msg` API 响应。
     */
    sendPrivateMsg(userId, message) {
        const segments = msgbuilder.format(message);
        return this.request('send_msg', { user_id: userId, message_type: 'private', message: segments });
    }

    /**
     * 获取群成员信息。
     * @param {number|string} groupId 群号。
     * @param {number|string} userId 用户 QQ号。
     * @returns {Promise<Object>} 群成员信息。
     */
    getGroupMemberInfo(groupId, userId) {
        return this.request('get_group_member_info', { group_id: groupId, user_id: userId });
    }

    /**
     * 根据消息 ID 获取消息详情。
     * @param {number|string} messageId 消息 ID。
     * @returns {Promise<Object>} 消息详情。
     */
    getMsg(messageId) {
        return this.request('get_msg', { message_id: messageId });
    }

    /**
     * 关闭连接并禁用自动重连。
     * @returns {void}
     */
    close() {
        clearTimeout(this.reconnectTimer);
        this.connection.reconnect = false;
        this.socket?.close();
    }
}