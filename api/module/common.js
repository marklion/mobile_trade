const db_opt = require('../db_opt');
const plan_lib = require('../lib/plan_lib');
const rbac_lib = require('../lib/rbac_lib');
const moment = require('moment');
const util_lib = require('../lib/util_lib');
const api_param_result_define = require('../api_param_result_define');
const group_lib = require('../lib/group_lib');

const export_center = {
    task_queue: [],
    is_executing: false,
    execute_tasks: async function () {
        let task = this.task_queue.shift();
        while (task) {
            let url = '';
            try {
                url = await task.func();

            } catch (error) {
                console.log(error);
            }

            let exist_record = await db_opt.get_sq().models.export_record.findByPk(task.er_id);
            if (exist_record) {
                exist_record.url = url;
                exist_record.create_time = moment().format('YYYY-MM-DD HH:mm:ss');
                await exist_record.save();
            }
            task = this.task_queue.shift();
        }
    },
    push_task: function (func, er_id) {
        this.task_queue.push({ func, er_id });
        if (!this.is_executing) {
            this.is_executing = true;
            this.execute_tasks().finally(() => {
                this.is_executing = false;
            });
        }
    },
}

async function do_export_later(token, name, func) {
    let user = await rbac_lib.get_user_by_token(token);
    let new_er = await db_opt.get_sq().models.export_record.create({
        name: name,
        url: '',
    })
    await user.addExport_record(new_er);
    export_center.push_task(func, new_er.id);
    return { result: true };
}
module.exports = {
    fetch_driver: {
        name: '获取或创建司机',
        description: '获取或创建司机',

        is_write: true,
        is_get_api: false,
        params: {
            name: { type: String, have_to: false, mean: '司机姓名', example: '张三' },
            id_card: { type: String, have_to: false, mean: '司机身份证', example: '1234567890' },
            phone: { type: String, have_to: true, mean: '司机电话', example: '18911992582' },
        },
        result: {
            id: { type: Number, mean: '司机ID', example: 1 },
            name: { type: String, mean: '司机姓名', example: '张三' },
            id_card: { type: String, mean: '司机身份证', example: '1234567890' },
            phone: { type: String, mean: '司机电话', example: '18911992582' },
        },
        func: async function (body, token) {
            return (await plan_lib.fetch_driver(body.name, body.phone, body.id_card)).toJSON();
        },
    },
    fetch_vehicle: {
        name: '获取或创建车辆信息',
        description: '获取或创建车辆信息',

        is_write: true,
        is_get_api: false,
        params: {
            plate: { type: String, have_to: true, mean: '车牌', example: '车牌' },
        },
        result: {
            id: { type: Number, mean: '车辆ID', example: 1 },
            plate: { type: String, mean: '车牌', example: '车牌' },
            is_behind: { type: Boolean, mean: '是否挂车', example: true },
        },
        func: async function (body, token) {
            let lastChar = body.plate.charAt(body.plate.length - 1);
            return await plan_lib.fetch_vehicle(body.plate, (lastChar === '挂'));
        },
    },
    order_update: {
        name: '更新订单',
        description: '更新订单',
        is_write: true,
        is_get_api: false,
        params: {
            plan_id: { type: Number, have_to: true, mean: '计划ID', example: 1 },
            plan_time: { type: String, have_to: false, mean: '计划时间', example: '2020-01-01 12:00:00' },
            main_vehicle_plate: { type: String, have_to: false, mean: '主车车牌', example: '主车车牌' },
            behind_vehicle_plate: { type: String, have_to: false, mean: '挂车车牌', example: '挂车车牌' },
            driver_name: { type: String, have_to: false, mean: '司机姓名', example: '张三' },
            driver_phone: { type: String, have_to: false, mean: '司机电话', example: '19999991111' },
            trans_company_name: { type: String, have_to: false, mean: '承运公司', example: '承运公司名称' },
            comment: { type: String, have_to: false, mean: '备注', example: '备注' },
            use_for: { type: String, have_to: false, mean: '用途', example: '用途' },
            drop_address: { type: String, have_to: false, mean: '卸货地址', example: '卸货地址' },
        },
        result: {
            result: { type: Boolean, mean: '结果', example: true }
        },
        func: async function (body, token) {
            plan_lib.sanitize_order_update_body(body);
            let main_vehicle_id = undefined;
            if (body.main_vehicle_plate) {
                main_vehicle_id = (await plan_lib.fetch_vehicle(body.main_vehicle_plate, false)).id;
            }
            let behind_vehicle_id = undefined;
            if (body.behind_vehicle_plate) {
                behind_vehicle_id = (await plan_lib.fetch_vehicle(body.behind_vehicle_plate, true)).id;
            }
            let driver_id = undefined;
            if (body.driver_phone || body.driver_name) {
                let orig_driver = (await util_lib.get_single_plan_by_id(body.plan_id)).driver;
                let driver_name = body.driver_name || orig_driver.name;
                let driver_phone = body.driver_phone || orig_driver.phone;
                let driver = await plan_lib.fetch_driver(driver_name, driver_phone, orig_driver.id_card);
                // 如果提供了新的司机姓名，更新司机姓名
                if (body.driver_name && driver.name != body.driver_name) {
                    driver.name = body.driver_name;
                    await driver.save();
                }
                driver_id = driver.id;
            }
            await plan_lib.update_single_plan(body.plan_id, token, {
                plan_time: body.plan_time,
                main_vehicle_id: main_vehicle_id,
                behind_vehicle_id: behind_vehicle_id,
                driver_id: driver_id,
                comment: body.comment,
                use_for: body.use_for,
                drop_address: body.drop_address,
                trans_company_name: body.trans_company_name
            });
            return { result: true };
        },
    },
    contract_update: {
        name: '更新合同',
        description: '更新合同',
        is_write: true,
        is_get_api: false,
        params: {
            contract_id: { type: Number, have_to: true, mean: '合同ID', example: 1 },
            begin_time: { type: String, have_to: false, mean: '开始时间', example: '2020-01-01 12:00:00' },
            end_time: { type: String, have_to: false, mean: '结束时间', example: '2020-01-01 12:00:00' },
            number: { type: String, have_to: false, mean: '合同号', example: 1 },
            customer_code: { type: String, have_to: false, mean: '客户合同号', example: 1 },
            concern_stuff_date: { type: Boolean, have_to: false, mean: '是否分开设置物料有效期', example: false },
        },
        result: {
            result: { type: Boolean, mean: '结果', example: true }
        },
        func: async function (body, token) {
            let company = await rbac_lib.get_company_by_token(token);
            let contract = await db_opt.get_sq().models.contract.findByPk(body.contract_id);
            if (await company.hasBuy_contract(contract) || await company.hasSale_contract(contract)) {
                await plan_lib.update_contract(body.contract_id, body.begin_time, body.end_time, body.number, body.customer_code, body.concern_stuff_date);
            }
            else {
                throw { err_msg: '无权限' };
            }
            return { result: true };
        },
    },
    get_vehicle_pair: {
        name: '获取车辆历史数据',
        description: '获取车辆历史数据',
        is_write: false,
        is_get_api: true,
        params: {
        },
        result: {
            pairs: {
                type: Array, mean: '车辆对', explain: {
                    main_vehicle_plate: { type: String, mean: '主车车牌', example: '主车车牌' },
                    behind_vehicle_plate: { type: String, mean: '挂车车牌', example: '挂车车牌' },
                    driver_phone: { type: String, mean: '司机电话', example: '司机电话' },
                    driver_name: { type: String, mean: '司机姓名', example: '司机姓名' },
                }
            },
        },
        func: async function (body, token) {
            let ret = await plan_lib.get_self_vehicle_pairs(token, body.pageNo);
            return {
                pairs: ret.rows,
                total: ret.count
            }
        }
    },
    get_order_by_id: function (view_role) {
        const params = {
            plan_id: { type: Number, have_to: true, mean: '订单ID', example: 1 },
        };
        if (view_role === 'sale_management') {
            params.stat_context_company_id = { type: Number, have_to: false, mean: '集团场景操作主体公司id', example: 1 };
        }
        return {
            name: '获取订单详情',
            description: '获取订单详情',
            is_write: false,
            is_get_api: true,
            params: params,
            result: {
                plan: { type: Object, mean: '订单', explain: api_param_result_define.plan_detail_define },
            },
            func: async function (body, token) {
                return {
                    plan: await plan_lib.get_order_detail(body.plan_id, token, view_role, body.stat_context_company_id),
                };
            },
        };
    },
    make_sold_order_search: function (name, description, is_buy, brief = false) {
        return {
            name: name,
            description: description,
            is_write: false,
            is_get_api: true,
            params: api_param_result_define.order_search_cond,
            result: {
                plans: {
                    type: Array,
                    mean: '计划',
                    explain: brief ? api_param_result_define.plan_brief_define : api_param_result_define.plan_detail_define,
                },
            },
            func: async function (body, token) {
                let company = await group_lib.resolve_stat_company(token, body.stat_context_company_id);
                let search_ret = await plan_lib.search_sold_plans(company, body.pageNo, body, is_buy, brief);
                return { plans: search_ret.rows, total: search_ret.count };
            },
        };
    },
    make_bought_order_search: function (name, description, is_buy, brief = false) {
        return {
            name: name,
            description: description,
            is_write: false,
            is_get_api: true,
            params: api_param_result_define.order_search_cond,
            result: {
                plans: {
                    type: Array,
                    mean: '订单',
                    explain: brief ? api_param_result_define.plan_brief_define : api_param_result_define.plan_detail_define,
                },
            },
            func: async function (body, token) {
                let user = await rbac_lib.get_user_by_token(token);
                let home = await rbac_lib.get_company_by_token(token);
                let ctx = await group_lib.resolve_stat_company(token, body.stat_context_company_id);
                let search_ret;
                if (ctx.id !== home.id) {
                    search_ret = await plan_lib.search_bought_plans_as_buyer_company(ctx, body.pageNo, body, is_buy, brief);
                } else {
                    search_ret = await plan_lib.search_bought_plans_with_contract_authorization(user, home, body.pageNo, body, is_buy, brief);
                }
                return { plans: search_ret.rows, total: search_ret.count };
            },
        };
    },
    do_export_later: do_export_later,
    export_plans: function (func) {
        return {
            name: '导出计划',
            description: '导出计划',
            is_write: false,
            is_get_api: false,
            need_rbac: true,
            params: {
                start_time: { type: String, have_to: true, mean: '开始时间', example: '2020-01-01' },
                end_time: { type: String, have_to: true, mean: '结束时间', example: '2020-01-01' },
                stuff_id: { type: Number, have_to: false, mean: '物料ID', example: 12 },
                company_id: { type: Number, have_to: false, mean: '公司ID', example: 22 },
                stat_context_company_id: { type: Number, have_to: false, mean: '集团场景操作主体公司id', example: 1 },
                m_start_time: { type: String, have_to: false, mean: '开始时间（时：分：秒）', example: '2020-01-01 22:22:22' },
                m_end_time: { type: String, have_to: false, mean: '结束时间（时：分：秒）', example: '2020-01-01 22:22:22' },
                weight_time_type: { type: String, have_to: false, mean: '称重时间筛选类型(first:一次称重/second:二次称重)', example: 'first' },
                columns: {
                    type: Array, have_to: false, mean: '列定义', explain: {
                        name: { type: String, have_to: true, mean: '列名', example: 'plan_time' },
                        label: { type: String, have_to: true, mean: '列标签', example: '计划时间' },
                    }
                }
            },
            result: {
                result: { type: Boolean, mean: '导出结果', example: true },
            },
            func: async function (body, token) {
                return await do_export_later(token, '导出计划', async () => {
                    return await func(body, token);
                });
            }
        };
    },
    contract_res_detail_define: {
        id: { type: Number, mean: '合同ID', example: 1 },
        sign_time: { type: String, mean: '签订时间', example: '2020-01-01 12:00:00' },
        balance: { type: Number, mean: '余额', example: 1 },
        begin_time: { type: String, mean: '开始时间', example: '2020-01-01 12:00:00' },
        end_time: { type: String, mean: '结束时间', example: '2020-01-01 12:00:00' },
        number: { type: String, mean: '合同号', example: "abc" },
        customer_code: { type: String, mean: '客户合同号', example: "sss" },
        concern_stuff_date: { type: Boolean, mean: '是否分开设置物料有效期', example: false },
        rbac_users: {
            type: Array, mean: '授权用户', explain: {
                id: { type: Number, mean: '用户ID', example: 1 },
                name: { type: String, mean: '用户姓名', example: '用户姓名' },
                phone: { type: String, mean: '用户电话', example: '用户电话' },
            }
        }
    },
    get_queue_order_number: function (er_id) {
        let index = export_center.task_queue.findIndex(task => task.er_id === er_id);
        return index;
    }
}