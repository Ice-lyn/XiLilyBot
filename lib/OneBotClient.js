import { EventEmitter } from 'node:events';
import WebSocket from 'ws';

export default class OneBotClient extends EventEmitter {
    constructor(connection) {
        super();
        this.connection = connection;
        this.socket = null;
        this.reconnectTimer = null;
    }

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

    handleMessage(data) {
        let pack;
        try {
            pack = JSON.parse(data.toString());
        } catch (error) {
            console.error('无法解析 OneBot WebSocket 消息:', error.message);
            return;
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

    sendWSPack(pack) {
        if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
            throw new Error('OneBot WebSocket 尚未连接');
        }
        this.socket.send(typeof pack === 'string' ? pack : JSON.stringify(pack));
    }

    request(action, params, timeout = 10000) {
        const echo = `${Date.now()}_${Math.random().toString(36).slice(2)}`;
        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
                this.removeAllListeners(`packid_${echo}`);
                reject(new Error(`${action} 请求超时`));
            }, timeout);
            this.once(`packid_${echo}`, data => {
                clearTimeout(timer);
                resolve(data);
            });
            try {
                this.sendWSPack({ action, params, echo });
            } catch (error) {
                clearTimeout(timer);
                this.removeAllListeners(`packid_${echo}`);
                reject(error);
            }
        });
    }

    sendGroupMsg(groupId, message) {
        const segments = msgbuilder.format(message);
        return this.request('send_msg', { group_id: groupId, message_type: 'group', message: segments });
    }

    sendPrivateMsg(userId, message) {
        const segments = msgbuilder.format(message);
        return this.request('send_msg', { user_id: userId, message_type: 'private', message: segments });
    }

    getGroupMemberInfo(groupId, userId) {
        return this.request('get_group_member_info', { group_id: groupId, user_id: userId });
    }

    getMsg(messageId) {
        return this.request('get_msg', { message_id: messageId });
    }

    close() {
        clearTimeout(this.reconnectTimer);
        this.connection.reconnect = false;
        this.socket?.close();
    }
}