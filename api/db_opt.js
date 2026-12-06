const { Sequelize, DataTypes, Op } = require('sequelize');
const cls = require('cls-hooked');
const namespace = cls.createNamespace('my-very-own-namespace');
Sequelize.useCLS(namespace);

function getDecimalValue(fieldName) {
    return function () {
        const value = this.getDataValue(fieldName);
        return value === null ? null : parseFloat(value);
    };
}
function get_db_handle() {
    const sequelize = new Sequelize(process.env.DB_NAME, process.env.DB_USER, process.env.DB_PASS, {
        dialect: 'mysql',
        dialectModule: require('mysql2'),
        host: process.env.DB_HOST,
        define: {
            freezeTableName: true,
            charset: 'utf8mb4'
        },
        logging: function (sql, time) {
            if (time > 100) {
                console.log(time + '->' + sql);
            }
        },
        benchmark: true,
        pool: {
            max: 10,
            min: 0,
            acquire: 2000,
            idle: 10000
        },
        retry: {
            match: [
                /ETIMEDOUT/,
                /EHOSTUNREACH/,
                /ECONNRESET/,
                /ECONNREFUSED/,
                /EPIPE/,
                /SequelizeConnectionError/,
                /SequelizeConnectionRefusedError/,
                /SequelizeHostNotFoundError/,
                /SequelizeHostNotReachableError/,
                /SequelizeInvalidConnectionError/,
                /SequelizeConnectionTimedOutError/
            ],
            max: 5 // 最大重试次数
        }
    });
    return sequelize;
}
let g_sq;

let db_opt = {
    Op: Op,
    model: {
        rbac_user: {
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            name: { type: DataTypes.STRING },
            online_token: { type: DataTypes.STRING },
            online_time: { type: DataTypes.STRING },
            open_id: { type: DataTypes.STRING },
            phone: { type: DataTypes.STRING, unique: true },
            photo_path: { type: DataTypes.STRING },
            password: { type: DataTypes.STRING },
            email: { type: DataTypes.STRING },
            fixed: { type: DataTypes.BOOLEAN },
            prefer_order_begin_offset: { type: DataTypes.INTEGER, defaultValue: 0 },
            prefer_order_end_offset: { type: DataTypes.INTEGER, defaultValue: 1 },
            signature_pic: { type: DataTypes.STRING },
        },
        global_replace_form: {
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            replace_weighingSheet: { type: DataTypes.STRING, default: '称重单' },
            replace_count: { type: DataTypes.STRING, default: '载重量替换文字' },
            replace_fw_info: { type: DataTypes.STRING, default: '一次称重替换文字' },
            replace_sw_info: { type: DataTypes.STRING, default: '二次称重替换文字' },
            order_company: { type: DataTypes.STRING, default: '下单公司替换文字' },
            transportation_company: { type: DataTypes.STRING, default: '运输公司替换文字' },
            replace_p_time: { type: DataTypes.STRING, default: '首次计量时间替换文字' },
            replace_m_time: { type: DataTypes.STRING, default: '末次计量时间替换文字' },
            replace_seal_no: { type: DataTypes.STRING, default: '封号替换文字' },
        },
        rbac_role: {
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            name: { type: DataTypes.STRING },
            description: { type: DataTypes.STRING },
            is_readonly: { type: DataTypes.BOOLEAN, defaultValue: false },
        },
        rbac_module: {
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            name: { type: DataTypes.STRING, unique: true },
            description: { type: DataTypes.STRING },
        },
        company: {
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            name: { type: DataTypes.STRING, unique: true },
            py_search: { type: DataTypes.TEXT },
            script: { type: DataTypes.STRING },
            address: { type: DataTypes.STRING(2048) },
            contact: { type: DataTypes.STRING(2048) },
            attachment: { type: DataTypes.STRING },
            third_key: { type: DataTypes.STRING },
            third_url: { type: DataTypes.STRING },
            third_token: { type: DataTypes.STRING },
            stamp_pic: { type: DataTypes.STRING },
            zc_url: { type: DataTypes.STRING },
            zh_ssid: { type: DataTypes.STRING },
            event_types: { type: DataTypes.STRING },
            remote_event_url: { type: DataTypes.STRING },
            driver_notice: { type: DataTypes.STRING(4000) },
            notice: { type: DataTypes.STRING(4000) },
            zc_rpc_url: { type: DataTypes.STRING },
            zczh_back_end: { type: DataTypes.STRING },
            zczh_back_token: { type: DataTypes.STRING },
            pos_lat: { type: DataTypes.DECIMAL(12, 9), defaultValue: 0, get: getDecimalValue('pos_lat') },
            pos_lon: { type: DataTypes.DECIMAL(12, 9), defaultValue: 0, get: getDecimalValue('pos_lon') },
            distance_limit: { type: DataTypes.DECIMAL(12, 2), defaultValue: 0, get: getDecimalValue('distance_limit') },
            zc_phone: { type: DataTypes.STRING },
            check_in_stay_minutes: { type: DataTypes.INTEGER, defaultValue: 0 },
            logo: { type: DataTypes.STRING },
            price_impact_plan: { type: DataTypes.BOOLEAN, defaultValue: false },
            hide_impact_selector: { type: DataTypes.BOOLEAN, defaultValue: false },
            pressure_config: { type: DataTypes.BOOLEAN, defaultValue: false },
            check_qualification: { type: DataTypes.BOOLEAN, defaultValue: false },
            check_contract_expiration: { type: DataTypes.BOOLEAN, defaultValue: false },
            qualification_expiration_date: { type: DataTypes.STRING(20) },
            verify_pay_by_cash: { type: DataTypes.BOOLEAN, defaultValue: false },
            show_sc_in_field: { type: DataTypes.BOOLEAN, defaultValue: false },
            buy_config_hard: { type: DataTypes.BOOLEAN, defaultValue: false },
            push_messages_writable_roles: { type: DataTypes.BOOLEAN, defaultValue: false },
            ticket_hasOrhasnt_place: { type: DataTypes.BOOLEAN, defaultValue: false },
            access_control_permission: { type: DataTypes.BOOLEAN, defaultValue: false },
            support_location_detail: { type: DataTypes.BOOLEAN, defaultValue: false },
            barriergate_control_permission: { type: DataTypes.BOOLEAN, defaultValue: false },
            device_permission_control: { type: DataTypes.BOOLEAN, defaultValue: false },
            is_the_order_display_price: { type: DataTypes.BOOLEAN, defaultValue: false },
            hide_order_detail_price: { type: DataTypes.BOOLEAN, defaultValue: false },
            is_allowed_order_return: { type: DataTypes.BOOLEAN, defaultValue: false },
            change_finished_order_price_switch: { type: DataTypes.BOOLEAN, defaultValue: false },
            dup_not_permit: { type: DataTypes.BOOLEAN, defaultValue: false },
            need_driver_confirm: { type: DataTypes.BOOLEAN, defaultValue: false },
            is_group: { type: DataTypes.BOOLEAN, defaultValue: false },
            group_admin_user_id: { type: DataTypes.INTEGER, allowNull: true },
            parentGroupCompanyId: { type: DataTypes.INTEGER, allowNull: true },
            tplus_appkey: { type: DataTypes.TEXT },
            tplus_appsecret: { type: DataTypes.TEXT },
            tplus_market_oid: { type: DataTypes.TEXT },
            tplus_market_code: { type: DataTypes.TEXT },
            tplus_buy_inv_code: { type: DataTypes.TEXT },
            tplus_sale_inv_code: { type: DataTypes.TEXT },
            tplus_dep_code: { type: DataTypes.TEXT },
            tplus_self_dep_code: { type: DataTypes.TEXT },
            tplus_buy_dep_code: { type: DataTypes.TEXT },
        },
        group_member_data_grant: {
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            can_view: { type: DataTypes.BOOLEAN, defaultValue: false },
            can_operate: { type: DataTypes.BOOLEAN, defaultValue: false },
        },
        contract_discount_scheme: {
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            name: { type: DataTypes.STRING },
            delta_price: { type: DataTypes.DECIMAL(12, 2), defaultValue: 0, get: getDecimalValue('delta_price') },
        },
        contract_stuff_price: {
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            unit_price: { type: DataTypes.DECIMAL(12, 2), defaultValue: 0, get: getDecimalValue('unit_price') },
        },
        contract_stuff_scheme: {
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
        },
        plan: {
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            plan_time: { type: DataTypes.STRING },
            unit_price: { type: DataTypes.DECIMAL(12, 2), defaultValue: 0, get: getDecimalValue('unit_price') },
            status: { type: DataTypes.INTEGER, defaultValue: 0 },
            comment: { type: DataTypes.STRING },
            from_bidding: { type: DataTypes.BOOLEAN, defaultValue: false },
            count: { type: DataTypes.DECIMAL(12, 2), defaultValue: 0, get: getDecimalValue('count') },
            p_weight: { type: DataTypes.DECIMAL(12, 2), defaultValue: 0, get: getDecimalValue('p_weight') },
            m_weight: { type: DataTypes.DECIMAL(12, 2), defaultValue: 0, get: getDecimalValue('m_weight') },
            p_time: { type: DataTypes.STRING },
            m_time: { type: DataTypes.STRING },
            use_for: { type: DataTypes.STRING },
            drop_address: { type: DataTypes.STRING },
            register_time: { type: DataTypes.STRING },
            register_number: { type: DataTypes.INTEGER, defaultValue: 0 },
            register_comment: { type: DataTypes.STRING },
            enter_time: { type: DataTypes.STRING },
            manual_close: { type: DataTypes.BOOLEAN, defaultValue: false },
            call_time: { type: DataTypes.STRING },
            is_buy: { type: DataTypes.BOOLEAN, defaultValue: false },
            ticket_no: { type: DataTypes.STRING },
            seal_no: { type: DataTypes.STRING },
            trans_company_name: { type: DataTypes.STRING },
            enter_count: { type: DataTypes.DECIMAL(12, 2), defaultValue: 0, get: getDecimalValue('enter_count') },
            enter_attachment: { type: DataTypes.STRING },
            confirmed: { type: DataTypes.BOOLEAN, defaultValue: false },
            is_proxy: { type: DataTypes.BOOLEAN, defaultValue: false },
            is_repeat: { type: DataTypes.BOOLEAN, defaultValue: false },
            fapiao_delivered: { type: DataTypes.BOOLEAN, defaultValue: false },
            drop_take_zone_name: { type: DataTypes.STRING },
            checkout_delay: { type: DataTypes.BOOLEAN, defaultValue: false },
            first_weight: { type: DataTypes.STRING, defaultValue: '' },
            second_weight: { type: DataTypes.STRING, defaultValue: '' },
            first_weight_fileList: { type: DataTypes.TEXT, defaultValue: '' },
            second_weight_fileList: { type: DataTypes.TEXT, defaultValue: '' },
            dup_info: { type: DataTypes.STRING },
            expect_weight: { type: DataTypes.DECIMAL(12, 2), defaultValue: 0, get: getDecimalValue('expect_weight') },
            arrears: { type: DataTypes.DECIMAL(12, 2), defaultValue: 0, get: getDecimalValue('arrears') },
            outstanding_vehicles: { type: DataTypes.INTEGER, defaultValue: 0, },
            subsidy_price: { type: DataTypes.DECIMAL(12, 2), defaultValue: 0, get: getDecimalValue('subsidy_price') },
            king_dee_comment: { type: DataTypes.STRING },
            driver_confirm_time:{ type: DataTypes.STRING },
            complex_input: { type: DataTypes.TEXT },
        },
        vehicle: {
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            plate: { type: DataTypes.STRING, unique: true },
            is_behind: { type: DataTypes.BOOLEAN, defaultValue: false },
        },
        driver: {
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            name: { type: DataTypes.STRING },
            phone: { type: DataTypes.STRING, unique: true },
            id_card: { type: DataTypes.STRING },
            open_id: { type: DataTypes.STRING },
            signature_pic: { type: DataTypes.STRING },
        },
        stuff: {
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            name: { type: DataTypes.STRING },
            price: { type: DataTypes.DECIMAL(12, 2), defaultValue: 0, get: getDecimalValue('price') },
            comment: { type: DataTypes.STRING },
            next_price: { type: DataTypes.DECIMAL(12, 2), defaultValue: 0, get: getDecimalValue('next_price') },
            change_last_minutes: { type: DataTypes.INTEGER, defaultValue: 0 },
            expect_count: { type: DataTypes.DECIMAL(12, 2), defaultValue: 0, get: getDecimalValue('expect_count') },
            need_sc: { type: DataTypes.BOOLEAN, defaultValue: false },
            use_for_buy: { type: DataTypes.BOOLEAN, defaultValue: false },
            need_enter_weight: { type: DataTypes.BOOLEAN, defaultValue: false },
            no_need_register: { type: DataTypes.BOOLEAN, defaultValue: false },
            close_time: { type: DataTypes.STRING },
            delay_days: { type: DataTypes.INTEGER, defaultValue: 0 },
            next_comment: { type: DataTypes.STRING },
            next_operator: { type: DataTypes.STRING },
            need_exam: { type: DataTypes.BOOLEAN, defaultValue: false },
            concern_fapiao: { type: DataTypes.BOOLEAN, defaultValue: false },
            checkout_delay: { type: DataTypes.BOOLEAN, defaultValue: false },
            manual_weight: { type: DataTypes.BOOLEAN, defaultValue: false },
            ticket_prefix: { type: DataTypes.STRING },
            need_expect_weight: { type: DataTypes.BOOLEAN, defaultValue: false },
            stuff_code: { type: DataTypes.STRING },
            close_today: { type: DataTypes.BOOLEAN, defaultValue: false },
            second_unit: { type: DataTypes.STRING },
            coefficient: { type: DataTypes.DECIMAL(12, 2), defaultValue: 1.00, get: getDecimalValue('coefficient') },
            add_base: { type: DataTypes.STRING },
            auto_confirm_goods: { type: DataTypes.BOOLEAN, defaultValue: false },
            auto_confirm_order: { type: DataTypes.BOOLEAN, defaultValue: false },
            second_unit_decimal: { type: DataTypes.INTEGER, defaultValue: 2 },
            delay_checkout_time: { type: DataTypes.STRING },
            last_delay_checkout: { type: DataTypes.STRING },
            need_driver_sign: { type: DataTypes.BOOLEAN, defaultValue: false },
            protocol_doc_path: { type: DataTypes.TEXT },
            protocol_signers: { type: DataTypes.TEXT },
            complex_plugin:{type:DataTypes.TEXT},
        },
        contract: {
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            sign_time: { type: DataTypes.STRING },
            balance: { type: DataTypes.DECIMAL(12, 2), defaultValue: 0, get: getDecimalValue('balance') },
            begin_time: { type: DataTypes.STRING },
            end_time: { type: DataTypes.STRING },
            number: { type: DataTypes.STRING },
            customer_code: { type: DataTypes.STRING },
            concern_stuff_date: { type: DataTypes.BOOLEAN, defaultValue: false },
        },
        plan_history: {
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            time: { type: DataTypes.STRING },
            operator: { type: DataTypes.STRING },
            action_type: { type: DataTypes.STRING },
        },
        balance_history: {
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            time: { type: DataTypes.STRING },
            operator: { type: DataTypes.STRING },
            comment: { type: DataTypes.STRING },
            cash_increased: { type: DataTypes.DECIMAL(12, 2), defaultValue: 0, get: getDecimalValue('cash_increased') },
        },
        archive_plan: {
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            content: { type: DataTypes.TEXT("medium") },
        },
        price_history: {
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            time: { type: DataTypes.STRING },
            operator: { type: DataTypes.STRING },
            comment: { type: DataTypes.STRING },
            new_price: { type: DataTypes.DECIMAL(12, 2), defaultValue: 0, get: getDecimalValue('new_price') },
        },
        sc_req: {
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            name: { type: DataTypes.STRING },
            need_attach: { type: DataTypes.BOOLEAN, defaultValue: false },
            need_input: { type: DataTypes.BOOLEAN, defaultValue: false },
            need_expired: { type: DataTypes.BOOLEAN, defaultValue: false },
            belong_type: { type: DataTypes.INTEGER, defaultValue: 0 },
            prompt: { type: DataTypes.STRING },
            add_to_export: { type: DataTypes.BOOLEAN, defaultValue: false },
        },
        sc_content: {
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            expired_time: { type: DataTypes.STRING },
            attachment: { type: DataTypes.STRING },
            input: { type: DataTypes.STRING },
            passed: { type: DataTypes.BOOLEAN, defaultValue: false },
            checker: { type: DataTypes.STRING },
            comment: { type: DataTypes.STRING },
            check_time: { type: DataTypes.STRING },
        },
        bidding_config: {
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            total: { type: DataTypes.DECIMAL(12, 2), defaultValue: 0, get: getDecimalValue('total') },
            comment: { type: DataTypes.STRING },
            min: { type: DataTypes.DECIMAL(12, 2), defaultValue: 0, get: getDecimalValue('min') },
            max: { type: DataTypes.DECIMAL(12, 2), defaultValue: 0, get: getDecimalValue('max') },
            total_turn: { type: DataTypes.INTEGER, defaultValue: 0 },
            pay_first: { type: DataTypes.DECIMAL(12, 2), defaultValue: 0, get: getDecimalValue('pay_first') },
            status: { type: DataTypes.INTEGER, defaultValue: 0 },
            customer_confirm_time: { type: DataTypes.STRING },
            confirm_opt_name: { type: DataTypes.STRING },
            price_hide: { type: DataTypes.BOOLEAN, defaultValue: false },
        },
        bidding_turn: {
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            finish: { type: DataTypes.BOOLEAN, defaultValue: false },
            begin_time: { type: DataTypes.STRING, allowNull: false },
            end_time: { type: DataTypes.STRING, allowNull: false },
            turn: { type: DataTypes.INTEGER, defaultValue: 0 },
        },
        bidding_item: {
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            price: { type: DataTypes.DECIMAL(12, 2), defaultValue: 0, get: getDecimalValue('price') },
            time: { type: DataTypes.STRING },
            accept: { type: DataTypes.BOOLEAN, defaultValue: false },
            win: { type: DataTypes.BOOLEAN, defaultValue: false },
        },
        hd_base_info: {
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            name: { type: DataTypes.STRING },
            base_id: { type: DataTypes.STRING },
            unit: { type: DataTypes.STRING },
            type: { type: DataTypes.STRING },
            code: { type: DataTypes.STRING },
            pid: { type: DataTypes.STRING },
        },
        dc_status: {
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            name: { type: DataTypes.STRING },
            mac: { type: DataTypes.STRING },
            status: { type: DataTypes.INTEGER, defaultValue: 0 },
        },
        vehicle_team: {
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            name: { type: DataTypes.STRING },
        },
        vehicle_set: {
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
        },
        export_record: {
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            name: { type: DataTypes.STRING },
            create_time: { type: DataTypes.STRING },
            url: { type: DataTypes.STRING },
        },
        question: {
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            name: { type: DataTypes.STRING(4000) },
        },
        option_answer: {
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            name: { type: DataTypes.STRING(4000) },
            is_correct: { type: DataTypes.BOOLEAN, defaultValue: false },
        },
        exam_paper: {
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            name: { type: DataTypes.STRING },
            pass_score: { type: DataTypes.INTEGER, defaultValue: 80 },
        },
        exam: {
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            name: { type: DataTypes.STRING },
            score: { type: DataTypes.INTEGER, defaultValue: 0 },
            sign_pic: { type: DataTypes.STRING },
        },
        exam_answer: {
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
        },
        plan_protocol_sign: {
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            signer_name: { type: DataTypes.STRING },
            sign_pic: { type: DataTypes.STRING },
            sign_time: { type: DataTypes.STRING },
        },
        blacklist: {
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            reason: { type: DataTypes.STRING, allowNull: true },
        },
        sys_notice: {
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            message: { type: DataTypes.STRING },
            creator_name: { type: DataTypes.STRING },
            is_published: { type: DataTypes.BOOLEAN, defaultValue: false },
        },
        drop_take_zone: {
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            name: { type: DataTypes.STRING },
        },
        region_capacity: {
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            name: { type: DataTypes.STRING },
            parking_count: { type: DataTypes.INTEGER, defaultValue: 0 },
            is_open: { type: DataTypes.BOOLEAN, defaultValue: false },
        },
        field_check_table: {
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            name: { type: DataTypes.STRING },
            template_path: { type: DataTypes.STRING },
            require_before_call: { type: DataTypes.BOOLEAN, defaultValue: false },
            require_before_confirm: { type: DataTypes.BOOLEAN, defaultValue: false },
        },
        field_check_item: {
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            name: { type: DataTypes.STRING },
            need_input: { type: DataTypes.BOOLEAN, defaultValue: false },
            need_photo: { type: DataTypes.BOOLEAN, defaultValue: false },
        },
        fc_plan_table: {
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            finish_time: { type: DataTypes.STRING },
        },
        fc_check_result: {
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            pass_time: { type: DataTypes.STRING },
            input: { type: DataTypes.STRING },
        },
        u8c_config: {
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            system_code: { type: DataTypes.STRING },
            usercode: { type: DataTypes.STRING },
            password: { type: DataTypes.STRING },
            url: { type: DataTypes.STRING },
            corpid: { type: DataTypes.STRING },
            cbiztype_sale: { type: DataTypes.STRING },
            cdeptid_sale: { type: DataTypes.STRING },
            csalecorpid: { type: DataTypes.STRING },
            ccalbodyid: { type: DataTypes.STRING },
            ccurrencytypeid: { type: DataTypes.STRING },
            cbiztype_buy: { type: DataTypes.STRING },
            cdeptid_buy: { type: DataTypes.STRING },
            cpurorganization: { type: DataTypes.STRING },
            idiscounttaxtype: { type: DataTypes.STRING },
            ntaxrate_buy: { type: DataTypes.STRING },
            vnote: { type: DataTypes.STRING },
            coperatorid: { type: DataTypes.STRING },
        },
        u8c_order_info: {
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            run_log: { type: DataTypes.TEXT },
            error_msg: { type: DataTypes.TEXT },
            operator: { type: DataTypes.STRING },
            time: { type: DataTypes.STRING },
            is_running: { type: DataTypes.BOOLEAN, defaultValue: false },
        },
        tplus_config: {
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            buy_settle_time: { type: DataTypes.STRING, defaultValue: '00:00:00' },
            buy_settle_cycle: { type: DataTypes.INTEGER, defaultValue: 5 },
            buy_settle_cycle_end: { type: DataTypes.INTEGER, defaultValue: 0 },
            buy_stuff_prices: { type: DataTypes.TEXT, defaultValue: '[]' },
            buy_last_settle_time: { type: DataTypes.STRING },
            sale_settle_time: { type: DataTypes.STRING, defaultValue: '00:00:00' },
            sale_settle_cycle: { type: DataTypes.INTEGER, defaultValue: 5 },
            sale_settle_cycle_end: { type: DataTypes.INTEGER, defaultValue: 0 },
            sale_last_settle_time: { type: DataTypes.STRING },
        },
        tplus_settle_record: {
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            settle_time: { type: DataTypes.STRING },
            settle_type: { type: DataTypes.STRING },
            status: { type: DataTypes.STRING },
            plate_summary: { type: DataTypes.STRING },
            operator: { type: DataTypes.STRING },
        },
        tplus_push_log: {
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            push_time: { type: DataTypes.STRING },
            success: { type: DataTypes.BOOLEAN, defaultValue: false },
            execute_result: { type: DataTypes.STRING },
            operator: { type: DataTypes.STRING },
            unit_price: { type: DataTypes.DECIMAL(12, 2), defaultValue: 0, get: getDecimalValue('unit_price') },
            in_process:{ type: DataTypes.BOOLEAN, defaultValue: false },
        },
        delegate: {
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            name: { type: DataTypes.STRING },
            code: { type: DataTypes.STRING },
            stamp_pic: { type: DataTypes.STRING },
        },
        sct_scale_item: {
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            name: { type: DataTypes.STRING },
            type: { type: DataTypes.STRING },
        },
        plan_sct_info: {
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            value: { type: DataTypes.STRING },
        },
        subsidy_gate_discount: {
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            gate: { type: DataTypes.DECIMAL(12, 2), defaultValue: 0, get: getDecimalValue('gate') },
            discount: { type: DataTypes.DECIMAL(12, 2), defaultValue: 0, get: getDecimalValue('discount') },
            amount: { type: DataTypes.DECIMAL(12, 2), defaultValue: 0, get: getDecimalValue('amount') },
        },
        subsidy_record: {
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            range: { type: DataTypes.STRING },
            status: { type: DataTypes.STRING },
            order_count: { type: DataTypes.INTEGER, defaultValue: 0 },
        },
        extra_info_config: {
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            title: { type: DataTypes.STRING },
        },
        extra_info_content: {
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            content: { type: DataTypes.STRING },
        },
        king_dee_start_config: {
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            clientId: { type: DataTypes.STRING },
            clientSecret: { type: DataTypes.STRING },
            app_key: { type: DataTypes.STRING },
            app_secret: { type: DataTypes.STRING },
            stock_id: { type: DataTypes.STRING },
            unit_id: { type: DataTypes.STRING },
            last_check_timestamp: { type: DataTypes.STRING },
            outerInstanceId: { type: DataTypes.STRING },
            emp_number: { type: DataTypes.STRING },
            cess: { type: DataTypes.DECIMAL(12, 2), defaultValue: 0, get: getDecimalValue('cess') },
            need_checkout: { type: DataTypes.BOOLEAN, defaultValue: false },
            need_audit: { type: DataTypes.BOOLEAN, defaultValue: false },
        },
        batch_task: {
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            url: { type: DataTypes.STRING },
            task_name: { type: DataTypes.STRING },
            request_body: { type: DataTypes.TEXT },
            plan_ids: { type: DataTypes.TEXT },
            submit_token: { type: DataTypes.STRING },
            execution_key: { type: DataTypes.STRING },
            status: { type: DataTypes.STRING, defaultValue: 'pending' },
            total_count: { type: DataTypes.INTEGER, defaultValue: 0 },
            current_count: { type: DataTypes.INTEGER, defaultValue: 0 },
            success_count: { type: DataTypes.INTEGER, defaultValue: 0 },
            failure_count: { type: DataTypes.INTEGER, defaultValue: 0 },
            result: { type: DataTypes.TEXT },
            error_msg: { type: DataTypes.TEXT },
            started_at: { type: DataTypes.STRING },
            finished_at: { type: DataTypes.STRING },
        },
        audit_record: {
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            url: { type: DataTypes.STRING },
            body: { type: DataTypes.TEXT },
            submit_token: { type: DataTypes.STRING },
            submiter: { type: DataTypes.STRING },
            auditer: { type: DataTypes.STRING },
            submit_time: { type: DataTypes.STRING },
            audit_time: { type: DataTypes.STRING },
            close_time: { type: DataTypes.STRING },
            comment: { type: DataTypes.STRING },
            project_key: { type: DataTypes.STRING },
            project_name: { type: DataTypes.STRING },
            status: { type: DataTypes.STRING, defaultValue: 'pending' },
        },
        approval_config: {
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            approval_item_closed_order_price: { type: DataTypes.BOOLEAN, defaultValue: false },
            approval_item_manual_verify_pay: { type: DataTypes.BOOLEAN, defaultValue: false },
            approval_default_auditer: { type: DataTypes.STRING },
            approval_closed_order_price_mode: { type: DataTypes.STRING, defaultValue: 'default' },
            approval_manual_verify_pay_mode: { type: DataTypes.STRING, defaultValue: 'default' },
            approval_closed_order_price_auditer: { type: DataTypes.STRING },
            approval_manual_verify_pay_auditer: { type: DataTypes.STRING },
        },
        king_dee_error:{
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            error_string: { type: DataTypes.TEXT },
        },
        llm_export_record: {
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            export_description: { type: DataTypes.STRING },
            export_result: { type: DataTypes.TEXT },
            export_time: { type: DataTypes.STRING },
            status: { type: DataTypes.INTEGER, defaultValue: 0 },
            spend: { type: DataTypes.INTEGER, defaultValue: 0 },
            chart_result: { type: DataTypes.TEXT },
            sql: { type: DataTypes.TEXT },
        },
        device_permission_binding: {
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            device_name: { type: DataTypes.STRING },
            action: { type: DataTypes.STRING },
        },
        dispatch_config: {
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            ticket_title: { type: DataTypes.STRING },
            ticket_prefix: { type: DataTypes.STRING },
        },
        contract_stuff: {
            start_date: { type: DataTypes.STRING, allowNull: true },
            end_date: { type: DataTypes.STRING, allowNull: true },
        },
        trade_stuff:{
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            name: { type: DataTypes.STRING },
            expect_load:{ type: DataTypes.DECIMAL(12, 2), defaultValue: 0, get:getDecimalValue('expect_load') }
        },
        trade_contract:{
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            is_buy:{ type: DataTypes.BOOLEAN },
            begin_date: { type: DataTypes.STRING, allowNull: true },
            end_date: { type: DataTypes.STRING, allowNull: true },
            is_enabled: { type: DataTypes.BOOLEAN },
            balance: { type: DataTypes.DECIMAL(12, 2), defaultValue: 0, get:getDecimalValue('balance') }
        },
        trade_order:{
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            unit_price: { type: DataTypes.DECIMAL(12, 2), defaultValue: 0, get:getDecimalValue('unit_price')},
            count: { type: DataTypes.DECIMAL(12, 2), defaultValue: 0, get:getDecimalValue('count') },
            load_date:{ type: DataTypes.STRING, allowNull: true },
            running: { type: DataTypes.BOOLEAN },
            is_settled: { type: DataTypes.BOOLEAN, defaultValue: false }
        },
        trade_order_group:{
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            name: { type: DataTypes.STRING, allowNull: false },
            tolerance: { type: DataTypes.DECIMAL(12, 2), defaultValue: 0 , get:getDecimalValue('tolerance') },
            deviation: { type: DataTypes.DECIMAL(12, 2), defaultValue: 0, get:getDecimalValue('deviation') },
            profit: { type: DataTypes.DECIMAL(12, 2), defaultValue: 0, get:getDecimalValue('profit') },
        },
        trade_history_node:{
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            action: { type: DataTypes.STRING, allowNull: true },
            timestamp: { type: DataTypes.STRING, allowNull: true },
            operator: { type: DataTypes.STRING, allowNull: true },
            attachment: { type: DataTypes.STRING, allowNull: true },
            lat: { type: DataTypes.DOUBLE, allowNull: true },
            lon: { type: DataTypes.DOUBLE, allowNull: true },
        },
        trade_cash_node:{
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
            amount: { type: DataTypes.DECIMAL(12, 2), defaultValue: 0, get:getDecimalValue('amount') },
            balance_before: { type: DataTypes.DECIMAL(12, 2), defaultValue: 0, get:getDecimalValue('balance_before') },
            balance_after: { type: DataTypes.DECIMAL(12, 2), defaultValue: 0, get:getDecimalValue('balance_after') },
            reason: { type: DataTypes.STRING(2048), allowNull: true },
            timestamp: { type: DataTypes.STRING, allowNull: true },
            operator: { type: DataTypes.STRING, allowNull: true }
        },
    },
    make_associate: function (_sq) {
        _sq.models.rbac_user.belongsToMany(_sq.models.rbac_role, { through: 'rbac_user_role' });
        _sq.models.rbac_role.belongsToMany(_sq.models.rbac_user, { through: 'rbac_user_role' });
        _sq.models.rbac_role.belongsToMany(_sq.models.rbac_module, { through: 'rbac_role_module' });
        _sq.models.rbac_module.belongsToMany(_sq.models.rbac_role, { through: 'rbac_role_module' });
        _sq.models.rbac_user.belongsTo(_sq.models.company);
        _sq.models.company.hasMany(_sq.models.rbac_user);
        _sq.models.rbac_role.belongsTo(_sq.models.company);
        _sq.models.company.hasMany(_sq.models.rbac_role);
        _sq.models.rbac_module.belongsToMany(_sq.models.company, { through: 'company_module' });
        _sq.models.company.belongsToMany(_sq.models.rbac_module, { through: 'company_module' });

        _sq.models.export_record.belongsTo(_sq.models.rbac_user);
        _sq.models.rbac_user.hasMany(_sq.models.export_record);

        _sq.models.stuff.belongsTo(_sq.models.company);
        _sq.models.company.hasMany(_sq.models.stuff);
        _sq.models.contract.belongsTo(_sq.models.company, { as: 'buy_company' });
        _sq.models.contract.belongsTo(_sq.models.company, { as: 'sale_company' });
        _sq.models.company.hasMany(_sq.models.contract, { as: 'buy_contracts', foreignKey: 'buyCompanyId' });
        _sq.models.company.hasMany(_sq.models.contract, { as: 'sale_contracts', foreignKey: 'saleCompanyId' });
        _sq.models.stuff.belongsToMany(_sq.models.contract, { through: _sq.models.contract_stuff });
        _sq.models.contract.belongsToMany(_sq.models.stuff, { through: _sq.models.contract_stuff });
        _sq.models.contract_discount_scheme.belongsTo(_sq.models.company);
        _sq.models.company.hasMany(_sq.models.contract_discount_scheme);
        _sq.models.contract.belongsTo(_sq.models.contract_discount_scheme, { as: 'discount_scheme', foreignKey: 'discountSchemeId', constraints: false });
        _sq.models.contract_discount_scheme.hasMany(_sq.models.contract, { foreignKey: 'discountSchemeId', constraints: false });
        _sq.models.contract_stuff_price.belongsTo(_sq.models.contract);
        _sq.models.contract.hasMany(_sq.models.contract_stuff_price);
        _sq.models.contract_stuff_price.belongsTo(_sq.models.stuff);
        _sq.models.stuff.hasMany(_sq.models.contract_stuff_price);
        _sq.models.contract_stuff_scheme.belongsTo(_sq.models.contract);
        _sq.models.contract.hasMany(_sq.models.contract_stuff_scheme);
        _sq.models.contract_stuff_scheme.belongsTo(_sq.models.stuff);
        _sq.models.stuff.hasMany(_sq.models.contract_stuff_scheme);
        _sq.models.contract_stuff_scheme.belongsTo(_sq.models.contract_discount_scheme, {
            as: 'discount_scheme',
            foreignKey: 'discountSchemeId',
            constraints: false,
        });
        _sq.models.contract_discount_scheme.hasMany(_sq.models.contract_stuff_scheme, {
            foreignKey: 'discountSchemeId',
            constraints: false,
        });
        _sq.models.balance_history.belongsTo(_sq.models.contract);
        _sq.models.contract.hasMany(_sq.models.balance_history);
        _sq.models.price_history.belongsTo(_sq.models.stuff);
        _sq.models.stuff.hasMany(_sq.models.price_history);

        _sq.models.plan.belongsTo(_sq.models.company);
        _sq.models.company.hasMany(_sq.models.plan);
        _sq.models.plan.belongsTo(_sq.models.vehicle, { as: 'main_vehicle' });
        _sq.models.plan.belongsTo(_sq.models.vehicle, { as: 'behind_vehicle' });
        _sq.models.vehicle.hasMany(_sq.models.plan, { foreignKey: 'mainVehicleId' });
        _sq.models.vehicle.hasMany(_sq.models.plan, { foreignKey: 'behindVehicleId' });
        _sq.models.plan.belongsTo(_sq.models.driver);
        _sq.models.driver.hasMany(_sq.models.plan);
        _sq.models.plan.belongsTo(_sq.models.stuff);
        _sq.models.stuff.hasMany(_sq.models.plan);
        _sq.models.plan_history.belongsTo(_sq.models.plan);
        _sq.models.plan.hasMany(_sq.models.plan_history);
        _sq.models.archive_plan.belongsTo(_sq.models.plan);
        _sq.models.plan.hasOne(_sq.models.archive_plan);
        _sq.models.rbac_user.belongsToMany(_sq.models.contract, { through: 'user_contract' });
        _sq.models.contract.belongsToMany(_sq.models.rbac_user, { through: 'user_contract' });
        _sq.models.plan.belongsTo(_sq.models.rbac_user);
        _sq.models.rbac_user.hasMany(_sq.models.plan);

        _sq.models.sc_req.belongsTo(_sq.models.stuff);
        _sq.models.stuff.hasMany(_sq.models.sc_req);
        _sq.models.sc_content.belongsTo(_sq.models.sc_req);
        _sq.models.sc_req.hasMany(_sq.models.sc_content);
        _sq.models.sc_content.belongsTo(_sq.models.vehicle);
        _sq.models.vehicle.hasMany(_sq.models.sc_content);
        _sq.models.sc_content.belongsTo(_sq.models.driver);
        _sq.models.driver.hasMany(_sq.models.sc_content);

        _sq.models.bidding_config.belongsTo(_sq.models.stuff);
        _sq.models.stuff.hasMany(_sq.models.bidding_config);
        _sq.models.bidding_turn.belongsTo(_sq.models.bidding_config);
        _sq.models.bidding_config.hasMany(_sq.models.bidding_turn);
        _sq.models.bidding_item.belongsTo(_sq.models.bidding_turn);
        _sq.models.bidding_turn.hasMany(_sq.models.bidding_item);
        _sq.models.bidding_item.belongsTo(_sq.models.rbac_user);
        _sq.models.rbac_user.hasMany(_sq.models.bidding_item);

        _sq.models.hd_base_info.belongsTo(_sq.models.company);
        _sq.models.company.hasMany(_sq.models.hd_base_info);

        _sq.models.dc_status.belongsTo(_sq.models.company);
        _sq.models.company.hasMany(_sq.models.dc_status);

        _sq.models.vehicle_set.belongsTo(_sq.models.vehicle, { as: 'main_vehicle' });
        _sq.models.vehicle_set.belongsTo(_sq.models.vehicle, { as: 'behind_vehicle' });
        _sq.models.vehicle.hasMany(_sq.models.vehicle_set, { foreignKey: 'mainVehicleId' });
        _sq.models.vehicle.hasMany(_sq.models.vehicle_set, { foreignKey: 'behindVehicleId' });
        _sq.models.vehicle_set.belongsTo(_sq.models.driver);
        _sq.models.driver.hasMany(_sq.models.vehicle_set);

        _sq.models.vehicle_team.belongsTo(_sq.models.rbac_user);
        _sq.models.rbac_user.hasMany(_sq.models.vehicle_team);
        _sq.models.vehicle_set.belongsTo(_sq.models.vehicle_team);
        _sq.models.vehicle_team.hasMany(_sq.models.vehicle_set);

        _sq.models.option_answer.belongsTo(_sq.models.question);
        _sq.models.global_replace_form.belongsTo(_sq.models.company);
        _sq.models.company.hasOne(_sq.models.global_replace_form);
        _sq.models.question.hasMany(_sq.models.option_answer);
        _sq.models.question.belongsTo(_sq.models.company);
        _sq.models.company.hasMany(_sq.models.question);
        _sq.models.question.belongsToMany(_sq.models.exam_paper, { through: 'paper_question' });
        _sq.models.exam_paper.belongsToMany(_sq.models.question, { through: 'paper_question' });
        _sq.models.exam.belongsTo(_sq.models.exam_paper);
        _sq.models.exam_paper.hasMany(_sq.models.exam);
        _sq.models.exam.belongsTo(_sq.models.plan);
        _sq.models.plan.hasMany(_sq.models.exam);
        _sq.models.exam.belongsTo(_sq.models.driver);
        _sq.models.driver.hasMany(_sq.models.exam);
        _sq.models.exam_paper.belongsToMany(_sq.models.stuff, { through: 'paper_stuff' });
        _sq.models.stuff.belongsToMany(_sq.models.exam_paper, { through: 'paper_stuff' });
        _sq.models.exam_answer.belongsTo(_sq.models.option_answer);
        _sq.models.option_answer.hasMany(_sq.models.exam_answer);
        _sq.models.exam_answer.belongsTo(_sq.models.exam);
        _sq.models.exam.hasMany(_sq.models.exam_answer);
        _sq.models.plan_protocol_sign.belongsTo(_sq.models.plan);
        _sq.models.plan.hasMany(_sq.models.plan_protocol_sign);
        _sq.models.blacklist.belongsTo(_sq.models.company);
        _sq.models.company.hasMany(_sq.models.blacklist);
        _sq.models.blacklist.belongsTo(_sq.models.vehicle);
        _sq.models.vehicle.hasMany(_sq.models.blacklist);
        _sq.models.blacklist.belongsTo(_sq.models.driver);
        _sq.models.driver.hasMany(_sq.models.blacklist);
        _sq.models.bidding_item.hasOne(_sq.models.plan);
        _sq.models.plan.belongsTo(_sq.models.bidding_item);

        _sq.models.drop_take_zone.belongsTo(_sq.models.stuff);
        _sq.models.stuff.hasMany(_sq.models.drop_take_zone);

        _sq.models.region_capacity.belongsTo(_sq.models.company);
        _sq.models.company.hasMany(_sq.models.region_capacity);
        _sq.models.stuff.belongsTo(_sq.models.region_capacity);
        _sq.models.region_capacity.hasMany(_sq.models.stuff);

        _sq.models.field_check_table.belongsTo(_sq.models.stuff);
        _sq.models.stuff.hasMany(_sq.models.field_check_table);
        _sq.models.field_check_item.belongsTo(_sq.models.field_check_table);
        _sq.models.field_check_table.hasMany(_sq.models.field_check_item);
        _sq.models.field_check_table.belongsTo(_sq.models.rbac_role);
        _sq.models.rbac_role.hasMany(_sq.models.field_check_table);

        _sq.models.fc_plan_table.belongsTo(_sq.models.field_check_table);
        _sq.models.field_check_table.hasMany(_sq.models.fc_plan_table);
        _sq.models.fc_plan_table.belongsTo(_sq.models.plan);
        _sq.models.plan.hasMany(_sq.models.fc_plan_table);
        _sq.models.fc_plan_table.belongsTo(_sq.models.rbac_user);
        _sq.models.rbac_user.hasMany(_sq.models.fc_plan_table);
        _sq.models.fc_check_result.belongsTo(_sq.models.fc_plan_table);
        _sq.models.fc_plan_table.hasMany(_sq.models.fc_check_result);
        _sq.models.fc_check_result.belongsTo(_sq.models.field_check_item);
        _sq.models.field_check_item.hasMany(_sq.models.fc_check_result);

        _sq.models.company.hasOne(_sq.models.u8c_config);
        _sq.models.u8c_config.belongsTo(_sq.models.company);
        _sq.models.plan.belongsTo(_sq.models.u8c_order_info);
        _sq.models.u8c_order_info.hasMany(_sq.models.plan);
        _sq.models.u8c_order_info.belongsTo(_sq.models.company);
        _sq.models.company.hasMany(_sq.models.u8c_order_info);

        _sq.models.company.hasOne(_sq.models.tplus_config);
        _sq.models.tplus_config.belongsTo(_sq.models.company);
        _sq.models.company.hasMany(_sq.models.tplus_settle_record);
        _sq.models.tplus_settle_record.belongsTo(_sq.models.company);
        _sq.models.tplus_settle_record.hasMany(_sq.models.plan);
        _sq.models.plan.belongsTo(_sq.models.tplus_settle_record);
        _sq.models.plan.hasOne(_sq.models.tplus_push_log);
        _sq.models.tplus_push_log.belongsTo(_sq.models.plan);

        _sq.models.delegate.belongsTo(_sq.models.company);
        _sq.models.company.hasMany(_sq.models.delegate);
        _sq.models.delegate.hasMany(_sq.models.contract);
        _sq.models.contract.belongsTo(_sq.models.delegate);
        _sq.models.delegate.hasMany(_sq.models.plan);
        _sq.models.plan.belongsTo(_sq.models.delegate);

        _sq.models.sct_scale_item.belongsTo(_sq.models.stuff);
        _sq.models.stuff.hasMany(_sq.models.sct_scale_item);
        _sq.models.plan_sct_info.belongsTo(_sq.models.sct_scale_item);
        _sq.models.sct_scale_item.hasMany(_sq.models.plan_sct_info);
        _sq.models.plan_sct_info.belongsTo(_sq.models.plan);
        _sq.models.plan.hasMany(_sq.models.plan_sct_info);

        _sq.models.subsidy_gate_discount.belongsTo(_sq.models.stuff);
        _sq.models.stuff.hasMany(_sq.models.subsidy_gate_discount);
        _sq.models.subsidy_record.belongsTo(_sq.models.company);
        _sq.models.company.hasMany(_sq.models.subsidy_record);
        _sq.models.balance_history.belongsTo(_sq.models.subsidy_record);
        _sq.models.subsidy_record.hasMany(_sq.models.balance_history);

        _sq.models.company.hasMany(_sq.models.extra_info_config);
        _sq.models.extra_info_config.belongsTo(_sq.models.company);
        _sq.models.extra_info_config.hasMany(_sq.models.extra_info_content);
        _sq.models.extra_info_content.belongsTo(_sq.models.extra_info_config);
        _sq.models.plan.hasMany(_sq.models.extra_info_content);
        _sq.models.extra_info_content.belongsTo(_sq.models.plan);

        _sq.models.king_dee_start_config.belongsTo(_sq.models.stuff);
        _sq.models.stuff.hasOne(_sq.models.king_dee_start_config);

        _sq.models.batch_task.belongsTo(_sq.models.company);
        _sq.models.company.hasMany(_sq.models.batch_task);
        _sq.models.batch_task.belongsTo(_sq.models.rbac_user);
        _sq.models.rbac_user.hasMany(_sq.models.batch_task);
        _sq.models.audit_record.belongsTo(_sq.models.company);
        _sq.models.company.hasMany(_sq.models.audit_record);
        _sq.models.approval_config.belongsTo(_sq.models.company);
        _sq.models.company.hasOne(_sq.models.approval_config);

        _sq.models.company.hasMany(_sq.models.king_dee_error);
        _sq.models.king_dee_error.belongsTo(_sq.models.company);

        _sq.models.company.hasOne(_sq.models.rbac_user);
        _sq.models.rbac_user.belongsTo(_sq.models.company, { as: 'group_admin_user' });

        _sq.models.company.belongsTo(_sq.models.company, { as: 'parent_group_company' });
        _sq.models.company.hasMany(_sq.models.company, { as: 'group_member_companies', foreignKey: 'parentGroupCompanyId' });

        _sq.models.group_member_data_grant.belongsTo(_sq.models.company, { as: 'grant_group_company', foreignKey: 'groupCompanyId', constraints: false });
        _sq.models.company.hasMany(_sq.models.group_member_data_grant, { as: 'group_data_grants_as_group', foreignKey: 'groupCompanyId', constraints: false });
        _sq.models.group_member_data_grant.belongsTo(_sq.models.company, { as: 'grant_member_company', foreignKey: 'memberCompanyId', constraints: false });
        _sq.models.company.hasMany(_sq.models.group_member_data_grant, { as: 'group_data_grants_as_member', foreignKey: 'memberCompanyId', constraints: false });
        _sq.models.group_member_data_grant.belongsTo(_sq.models.rbac_user, { as: 'rbac_user', constraints: false });
        _sq.models.rbac_user.hasMany(_sq.models.group_member_data_grant, { as: 'group_member_data_grants', foreignKey: 'rbacUserId', constraints: false });
        _sq.models.company.belongsToMany(_sq.models.rbac_user, {
            as: 'granted_users',
            through: { model: _sq.models.group_member_data_grant, unique: false },
            foreignKey: { name: 'groupCompanyId', allowNull: false },
            otherKey: { name: 'rbacUserId', allowNull: false },
            constraints: false,
        });
        _sq.models.rbac_user.belongsToMany(_sq.models.company, {
            as: 'authorized_groups',
            through: { model: _sq.models.group_member_data_grant, unique: false },
            foreignKey: { name: 'rbacUserId', allowNull: false },
            otherKey: { name: 'groupCompanyId', allowNull: false },
            constraints: false,
        });
        _sq.models.llm_export_record.belongsTo(_sq.models.rbac_user);
        _sq.models.rbac_user.hasMany(_sq.models.llm_export_record);

        _sq.models.device_permission_binding.belongsTo(_sq.models.company);
        _sq.models.company.hasMany(_sq.models.device_permission_binding);
        _sq.models.device_permission_binding.belongsTo(_sq.models.rbac_role);
        _sq.models.rbac_role.hasMany(_sq.models.device_permission_binding);

        _sq.models.dispatch_config.belongsTo(_sq.models.stuff);
        _sq.models.stuff.hasMany(_sq.models.dispatch_config);
        _sq.models.plan.belongsTo(_sq.models.dispatch_config);
        _sq.models.dispatch_config.hasMany(_sq.models.plan);

        _sq.models.company.belongsToMany(_sq.models.rbac_user, {
            as: 'permitted_users',
            through: 'company_multi_user',
            constraints: false,
        });
        _sq.models.rbac_user.belongsToMany(_sq.models.company, {
            as: 'permitted_companies',
            through: 'company_multi_user',
            constraints: false,
        });
        _sq.models.trade_stuff.belongsTo(_sq.models.company);
        _sq.models.company.hasMany(_sq.models.trade_stuff);
        _sq.models.trade_contract.belongsTo(_sq.models.trade_stuff);
        _sq.models.trade_stuff.hasMany(_sq.models.trade_contract);
        _sq.models.trade_contract.belongsTo(_sq.models.company);
        _sq.models.company.hasMany(_sq.models.trade_contract);
        _sq.models.trade_order.belongsTo(_sq.models.trade_contract);
        _sq.models.trade_contract.hasMany(_sq.models.trade_order);
        _sq.models.trade_order.belongsTo(_sq.models.vehicle,{as:'main_vehicle'});
        _sq.models.vehicle.hasMany(_sq.models.trade_order,{foreignKey:'mainVehicleId'});
        _sq.models.trade_order.belongsTo(_sq.models.vehicle,{as:'behind_vehicle'});
        _sq.models.vehicle.hasMany(_sq.models.trade_order,{foreignKey:'behindVehicleId'});
        _sq.models.trade_order.belongsTo(_sq.models.driver);
        _sq.models.driver.hasMany(_sq.models.trade_order);
        _sq.models.trade_order_group.belongsTo(_sq.models.company);
        _sq.models.company.hasMany(_sq.models.trade_order_group);
        _sq.models.trade_order.belongsTo(_sq.models.trade_order_group);
        _sq.models.trade_order_group.hasMany(_sq.models.trade_order);
        _sq.models.trade_order.belongsTo(_sq.models.plan);
        _sq.models.plan.hasOne(_sq.models.trade_order);
        _sq.models.trade_history_node.belongsTo(_sq.models.trade_order);
        _sq.models.trade_order.hasMany(_sq.models.trade_history_node);
        _sq.models.trade_history_node.belongsTo(_sq.models.trade_order_group);
        _sq.models.trade_order_group.hasMany(_sq.models.trade_history_node);
        _sq.models.trade_cash_node.belongsTo(_sq.models.trade_order);
        _sq.models.trade_order.hasMany(_sq.models.trade_cash_node);
        _sq.models.trade_cash_node.belongsTo(_sq.models.trade_contract);
        _sq.models.trade_contract.hasMany(_sq.models.trade_cash_node);
    },
    // 各模型额外的 define 选项
    model_define_options: {
        contract_stuff: {
            paranoid: false,
        },
        // 同一张现场检查表在同一个计划下只能有一行：唯一索引兜底并发补建，防止产生重复 fc_plan_table
        fc_plan_table: {
            indexes: [
                { name: 'fc_plan_table_table_plan_uk', unique: true, fields: ['fieldCheckTableId', 'planId'] },
            ],
        },
    },
    // 唯一索引上线前，并发调用 prepare_empty_fc 可能已经产生重复 fc_plan_table；
    // sync 创建唯一索引之前先把存量重复行合并掉，否则建索引会失败
    dedupe_fc_plan_table: async function (sq) {
        if (!await sq.getQueryInterface().tableExists('fc_plan_table')) {
            return; // 全新数据库，sync 会直接建表带唯一索引
        }
        const groups = await sq.query(
            'SELECT planId, fieldCheckTableId FROM fc_plan_table GROUP BY planId, fieldCheckTableId HAVING COUNT(*) > 1',
            { type: Sequelize.QueryTypes.SELECT }
        );
        for (const group of groups) {
            await sq.transaction(async () => {
                const rows = await sq.models.fc_plan_table.findAll({
                    where: { planId: group.planId, fieldCheckTableId: group.fieldCheckTableId },
                    paranoid: false,
                    order: [['id', 'ASC']],
                });
                // 优先保留有效记录，再按已完成、最早的顺序选择
                let survivor_index = rows.findIndex(row => !row.deletedAt && row.finish_time);
                if (survivor_index === -1) {
                    survivor_index = rows.findIndex(row => !row.deletedAt);
                }
                if (survivor_index === -1) {
                    survivor_index = rows.findIndex(row => row.finish_time);
                }
                if (survivor_index === -1) {
                    survivor_index = 0;
                }
                const survivor = rows[survivor_index];
                const survivor_results = await sq.models.fc_check_result.findAll({
                    where: { fcPlanTableId: survivor.id },
                    paranoid: false,
                });
                const result_by_item = new Map(survivor_results.map(r => [r.fieldCheckItemId, r]));
                for (let i = 0; i < rows.length; i++) {
                    if (i === survivor_index) {
                        continue;
                    }
                    const loser = rows[i];
                    const loser_results = await sq.models.fc_check_result.findAll({
                        where: { fcPlanTableId: loser.id },
                        paranoid: false,
                    });
                    for (const result of loser_results) {
                        const exist = result_by_item.get(result.fieldCheckItemId);
                        if (!exist) {
                            // 保留行缺这个检查项的结果，直接挂过去
                            result.fcPlanTableId = survivor.id;
                            await result.save();
                            result_by_item.set(result.fieldCheckItemId, result);
                        } else {
                            // 仅补齐未提交表的空结果，保留已提交表的检查结论
                            if (!survivor.finish_time && (result.pass_time || result.input) && !(exist.pass_time || exist.input)) {
                                exist.pass_time = result.pass_time;
                                exist.input = result.input;
                                await exist.save();
                            }
                            await result.destroy({ force: true });
                        }
                    }
                    await loser.destroy({ force: true });
                    console.warn(`合并重复 fc_plan_table: plan=${group.planId}, field_check_table=${group.fieldCheckTableId}, 删除 id=${loser.id}, 保留 id=${survivor.id}`);
                }
            });
        }
    },
    install: async function () {
        console.log('run install');
        let sq = this.get_sq();
        Object.keys(this.model).forEach((key) => {
            sq.define(key, this.model[key], Object.assign({ paranoid: true }, this.model_define_options[key]));
        });
        this.make_associate(sq);
        await this.dedupe_fc_plan_table(sq);
        await sq.sync({ alter: { drop: false } });
        try {
            await sq.query(
                'UPDATE company c INNER JOIN company_group_member m ON c.id = m.memberCompanyId SET c.parentGroupCompanyId = m.groupCompanyId WHERE c.parentGroupCompanyId IS NULL'
            );
        } catch (e) {
            console.warn('skip company_group_member -> parentGroupCompanyId migrate:', e.message);
        }
        g_sq = sq;
    },
    get_sq: function () {
        let ret = null;
        if (!g_sq) {
            g_sq = get_db_handle();
        }
        ret = g_sq;

        return ret;
    }
};

module.exports = db_opt;