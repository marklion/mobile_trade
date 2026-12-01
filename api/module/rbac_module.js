const api_param_result_define = require('../api_param_result_define');
const rbac_lib = require('../lib/rbac_lib');
const db_opt = require('../db_opt');
const field_lib = require('../lib/field_lib');
const device_permission_lib = require('../lib/device_permission_lib');
module.exports = {
    name: 'rbac',
    description: '权限管理',
    methods: {
        module_get_company_all_user:{
            name: '获取所有所属公司用户',
            description: '获取所有所属公司用户',
            is_write: false,
            is_get_api: true,
            params: {},
            result: {
                all_user: {
                    type: Array, mean: '用户列表',
                    explain: {
                        id: { type: Number, mean: '用户id', example: 123 },
                        name: { type: String, mean: '用户姓名', example: 'user_example' },
                        phone: { type: String, mean: '用户手机号', example: '12345678901' },
                    }
                },
            },
            func: async (body, token) => {
                let company = await rbac_lib.get_company_by_token(token);
                let { count, rows } = await rbac_lib.get_all_users(company, body.pageNo);
                return { all_user: rows, total: count };
            },

        },
        role_get_all: {
            name: '获取所有角色',
            description: '获取所有角色',
            is_write: false,
            is_get_api: true,
            params: {},
            result: {
                all_role: {
                    type: Array, mean: '角色列表',
                    explain: {
                        id: { type: Number, mean: '角色id', example: 123 },
                        name: { type: String, mean: '角色名', example: 'role_example' },
                        description: { type: String, mean: '角色描述', example: 'role_desp_example' },
                        is_readonly: { type: Boolean, mean: '是否只读', example: true },
                        related_users: {
                            type: Array, mean: '关联用户列表', explain: {
                                id: { type: Number, mean: '用户id', example: 123 },
                                name: { type: String, mean: '用户姓名', example: 'user_example' },
                                phone: { type: String, mean: '用户手机号', example: '12345678901' },
                            }
                        },
                        related_modules: {
                            type: Array, mean: '关联模块列表', explain: {
                                id: { type: Number, mean: '模块id', example: 123 },
                                name: { type: String, mean: '模块名', example: 'module_example' },
                                description: { type: String, mean: '模块描述', example: 'module_desp_example' },
                            }
                        },
                        belong_company: { type: String, mean: '所属公司', example: 'company_example' },
                    },
                },
            },
            func: async (body, token) => {
                let company = await rbac_lib.get_company_by_token(token);
                let { count, rows } = await rbac_lib.get_all_roles(company, body.pageNo);
                return { all_role: rows, total: count };
            },
        },
        module_get_all: {
            name: '获取所有模块',
            description: '获取所有模块',
            is_write: false,
            is_get_api: true,
            params: {},
            result: {
                all_module: {
                    type: Array, mean: '模块列表', explain: {
                        id: { type: Number, mean: '模块id', example: 123 },
                        name: { type: String, mean: '模块名', example: 'module_example' },
                        description: { type: String, mean: '模块描述', example: 'module_desp_example' }
                    }
                },
            },
            func: async (body, token) => {
                let { count, rows } = await rbac_lib.get_all_modules(body.pageNo, token);
                return { all_module: rows, total: count };
            },
        },
        role_add: {
            name: '添加角色',
            description: '添加角色',

            is_write: true,
            is_get_api: false,
            params: {
                name: { type: String, have_to: true, mean: '角色名', example: 'role_example' },
                description: { type: String, have_to: false, mean: '角色描述', example: 'role_desp_example' },
                is_readonly: { type: Boolean, have_to: false, mean: '是否只读', example: true },
            },
            result: {
                result: { type: Boolean, mean: '添加结果', example: true },
            },
            func: async (body, token) => {
                let ret = { result: false };
                let company = await rbac_lib.get_company_by_token(token);
                if (company) {
                    await rbac_lib.add_role(body.name, body.description, body.is_readonly, company);
                    ret.result = true;
                }
                return ret;
            },
        },
        role_del: {
            name: '删除角色',
            description: '删除角色',

            is_write: true,
            is_get_api: false,
            params: {
                id: { type: Number, have_to: true, mean: '角色id', example: 123 },
            },
            result: {
                result: { type: Boolean, mean: '删除结果', example: true },
            },
            func: async (body, token) => {
                let ret = { result: false };
                let company = await rbac_lib.get_company_by_token(token);
                if (company) {
                    await rbac_lib.del_role(body.id, company);
                    ret.result = true;
                }
                return ret;
            },
        },
        bind_module2role: {
            name: '绑定模块到角色',
            description: '绑定模块到角色',

            is_write: true,
            is_get_api: false,
            params: {
                role_id: { type: Number, have_to: true, mean: '角色id', example: 123 },
                module_id: { type: Number, have_to: true, mean: '模块id', example: 123 },
            },
            result: {
                result: { type: Boolean, mean: '绑定结果', example: true },
            },
            func: async (body, token) => {
                let ret = { result: false };
                let company = await rbac_lib.get_company_by_token(token);
                if (company) {
                    await rbac_lib.connect_role2module(body.role_id, body.module_id);
                    ret.result = true;
                }
                return ret;
            },
        },
        unbind_module2role: {
            name: '解绑模块与角色',
            description: '解绑模块与角色',

            is_write: true,
            is_get_api: false,
            params: {
                role_id: { type: Number, have_to: true, mean: '角色id', example: 123 },
                module_id: { type: Number, have_to: true, mean: '模块id', example: 123 },
            },
            result: {
                result: { type: Boolean, mean: '解绑结果', example: true },
            },
            func: async (body, token) => {
                let ret = { result: false };
                let company = await rbac_lib.get_company_by_token(token);
                if (company) {
                    await rbac_lib.disconnect_role2module(body.role_id, body.module_id);
                    ret.result = true;
                }
                return ret;
            },
        },
        bind_role2user: {
            name: '绑定角色到用户',
            description: '绑定角色到用户',

            is_write: true,
            is_get_api: false,
            params: {
                phone: { type: String, have_to: true, mean: '手机号', example: '12345678901' },
                role_id: { type: Number, have_to: true, mean: '角色id', example: 123 },
            },
            result: {
                result: { type: Boolean, mean: '绑定结果', example: true },
            },
            func: async (body, token) => {
                let ret = { result: false };
                let company = await rbac_lib.get_company_by_token(token);
                let target_user = await db_opt.get_sq().models.rbac_user.findOne({ where: { phone: body.phone } });
                let role = await db_opt.get_sq().models.rbac_role.findByPk(body.role_id);
                if (!company) {
                    throw { err_msg: '公司不存在' };
                }
                if (!target_user) {
                    throw { err_msg: '用户不存在' };
                }
                if (!role || role.companyId !== company.id) {
                    throw { err_msg: '角色不存在或不属于当前公司' };
                }
                if (target_user.companyId === company.id || await target_user.hasPermitted_company(company)) {
                    await rbac_lib.connect_user2role(target_user.id, body.role_id);
                    ret.result = true;
                }
                else {
                    throw { err_msg: '公司不匹配' };
                }
                return ret;
            },
        },
        unbind_role2user: {
            name: '解绑角色与用户',
            description: '解绑角色与用户',
            is_write: true,
            is_get_api: false,
            params: {
                phone: { type: String, have_to: true, mean: '手机号', example: '12345678901' },
                role_id: { type: Number, have_to: true, mean: '角色id', example: 123 },
            },
            result: {
                result: { type: Boolean, mean: '解绑结果', example: true },
            },
            func: async (body, token) => {
                let ret = { result: false };
                let company = await rbac_lib.get_company_by_token(token);
                let target_user = await db_opt.get_sq().models.rbac_user.findOne({ where: { phone: body.phone } });
                let role = await db_opt.get_sq().models.rbac_role.findByPk(body.role_id);
                if (!company) {
                    throw { err_msg: '公司不存在' };
                }
                if (!target_user) {
                    throw { err_msg: '用户不存在' };
                }
                if (!role || role.companyId !== company.id) {
                    throw { err_msg: '角色不存在或不属于当前公司' };
                }
                if (target_user.companyId === company.id || await target_user.hasPermitted_company(company)) {
                    await rbac_lib.disconnect_user2role(target_user.id, body.role_id);
                    ret.result = true;
                }
                else {
                    throw { err_msg: '公司不匹配' };
                }
                return ret;
            },
        },
        get_dev_data: {
            name: '获取开发数据',
            description: '获取开发数据',
            is_write: false,
            is_get_api: false,
            params: {
            },
            result: api_param_result_define.dev_data,
            func: async (body, token) => {
                let company = await rbac_lib.get_company_by_token(token);
                return company;
            },
        },
        set_dev_data: {
            name: '设置开发数据',
            description: '设置开发数据',
            is_write: true,
            is_get_api: false,
            params: api_param_result_define.dev_data,
            result: {
                result: { type: Boolean, mean: '解绑结果', example: true },
            },
            func: async (body, token) => {
                let company = await rbac_lib.get_company_by_token(token);
                Object.keys(body).forEach(item => {
                    company[item] = body[item];
                });
                await company.save();
                return { result: true };
            },
        },
        get_company_contact: {
            name: '获取当前公司联系方式',
            description: '获取当前公司联系方式',
            need_rbac: false,
            is_write: false,
            is_get_api: false,
            params: {},
            result: {
                contact: { type: String, mean: '联系方式', example: '13800138000' },
            },
            func: async function (body, token) {
                let company = await rbac_lib.get_company_by_token(token);
                if (!company) {
                    throw { err_msg: '公司不存在' };
                }
                return { contact: company.contact || '' };
            },
        },
        set_company_contact: {
            name: '设置当前公司联系方式',
            description: '设置当前公司联系方式',
            need_rbac: false,
            is_write: true,
            is_get_api: false,
            params: {
                contact: { type: String, have_to: false, mean: '联系方式', example: '13800138000' },
            },
            result: {
                result: { type: Boolean, mean: '设置结果', example: true },
            },
            func: async function (body, token) {
                let company = await rbac_lib.get_company_by_token(token);
                if (!company) {
                    throw { err_msg: '公司不存在' };
                }
                let contact = '';
                if (body.contact !== undefined && body.contact !== null) {
                    contact = String(body.contact).trim();
                }
                if (contact.length > 2048) {
                    throw { err_msg: '联系方式过长' };
                }
                company.contact = contact;
                await company.save();
                return { result: true };
            },
        },
        add_fc_table2role: {
            name: '添加检查表到角色',
            description: '添加检查表到角色',
            is_write: true,
            is_get_api: false,
            params: {
                table_id: { type: Number, have_to: true, mean: '检查表id', example: 123 },
                role_id: { type: Number, have_to: true, mean: '角色ID', example: 123 },
            },
            result: {
                result: { type: Boolean, mean: '添加结果', example: true },
            },
            func: async function (body, token) {
                let role = await db_opt.get_sq().models.rbac_role.findByPk(body.role_id);
                let table = await db_opt.get_sq().models.field_check_table.findByPk(body.table_id, {
                    include:[db_opt.get_sq().models.stuff]
                });
                let company = await rbac_lib.get_company_by_token(token);

                if (role && table && company && await company.hasStuff(table.stuff)) {
                    await role.addField_check_table(table);
                    return { result: true };
                }
                else {
                    throw { err_msg: '角色或表不存在' };
                }
            },
        },
        device_action_get_all: {
            name: '获取设备动作列表',
            description: '获取可绑定的设备动作列表',
            is_write: false,
            is_get_api: false,
            params: {},
            result: {
                actions: {
                    type: Array, mean: '动作列表',
                    explain: {
                        name: { type: String, mean: '动作标识', example: 'gate_open' },
                        description: { type: String, mean: '动作描述', example: '开门/开闸' },
                    },
                },
            },
            func: async function () {
                return { actions: device_permission_lib.get_all_actions() };
            },
        },
        device_permission_get_all: {
            name: '获取设备权限绑定',
            description: '获取设备-动作-角色绑定关系',
            is_write: false,
            is_get_api: false,
            params: {
                device_name: { type: String, have_to: false, mean: '设备名称', example: '1号磅' },
            },
            result: {
                bindings: {
                    type: Array, mean: '绑定列表',
                    explain: {
                        id: { type: Number, mean: '绑定id', example: 1 },
                        device_name: { type: String, mean: '设备名称', example: '1号磅' },
                        action: { type: String, mean: '动作标识', example: 'gate_open' },
                        action_name: { type: String, mean: '动作描述', example: '开门/开闸' },
                        role_id: { type: Number, mean: '角色id', example: 1 },
                        role_name: { type: String, mean: '角色名', example: '现场操作员' },
                        role_description: { type: String, mean: '角色描述', example: '可操作设备' },
                    },
                },
            },
            func: async function (body, token) {
                let company = await rbac_lib.get_company_by_token(token);
                let bindings = await device_permission_lib.list(company, body.device_name);
                return { bindings: bindings };
            },
        },
        bind_device_action2role: {
            name: '绑定设备动作到角色',
            description: '增加设备、动作和角色的绑定关系',
            is_write: true,
            is_get_api: false,
            params: {
                device_name: { type: String, have_to: true, mean: '设备名称', example: '1号磅' },
                action: { type: String, have_to: true, mean: '动作标识', example: 'gate_open' },
                role_id: { type: Number, have_to: true, mean: '角色id', example: 1 },
            },
            result: {
                result: { type: Boolean, mean: '绑定结果', example: true },
            },
            func: async function (body, token) {
                let company = await rbac_lib.get_company_by_token(token);
                await device_permission_lib.bind(company, body.device_name, body.action, body.role_id);
                return { result: true };
            },
        },
        unbind_device_action2role: {
            name: '解绑设备动作与角色',
            description: '删除设备、动作和角色的绑定关系',
            is_write: true,
            is_get_api: false,
            params: {
                id: { type: Number, have_to: true, mean: '绑定id', example: 1 },
            },
            result: {
                result: { type: Boolean, mean: '解绑结果', example: true },
            },
            func: async function (body, token) {
                let company = await rbac_lib.get_company_by_token(token);
                await device_permission_lib.unbind(company, body.id);
                return { result: true };
            },
        },
        get_health_info: {
            name: '获取健康信息',
            description: '获取健康信息',
            is_write: false,
            is_get_api: true,
            params: {
            },
            result: {
                result: { type: String, mean: '健康信息', example: '健康信息' }
            },
            func: async function (body, token) {
                let company = await rbac_lib.get_company_by_token(token);
                let ret = await field_lib.dev_opt.get_health_info(company);
                return { result: ret };
            },
        },
        reboot: {
            name: '重启设备',
            description: '重启设备',
            is_write: true,
            is_get_api: false,
            params: {
            },
            result: {
                result: { type: Boolean, mean: '结果', example: true }
            },
            func: async function (body, token) {
                let company = await rbac_lib.get_company_by_token(token);
                await field_lib.dev_opt.reboot(company);
                return { result: true };
            },
        },

    }
}